import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { blobStore } from './store.js';

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'backend', 'data'));
const VAULT_FILE = path.join(DATA_DIR, 'vault.json');
const SECRET_FILE = path.join(DATA_DIR, 'secret.key');
const HISTORY_DIR = path.join(DATA_DIR, 'history');
const VAULT_TTL_SECONDS = 60 * 60 * 24 * 365;
const HISTORY_TTL_SECONDS = 60 * 60 * 24 * 90;

let secretKey = null;
let writeChain = Promise.resolve();

async function ensureDirs() {
  await fs.mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
  await fs.mkdir(HISTORY_DIR, { recursive: true, mode: 0o700 });
}

async function loadKey() {
  await ensureDirs();
  try {
    const raw = await fs.readFile(SECRET_FILE, 'utf8');
    const key = Buffer.from(raw.trim(), 'base64');
    if (key.length === 32) return key;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const key = crypto.randomBytes(32);
  await fs.writeFile(SECRET_FILE, key.toString('base64'), { mode: 0o600 });
  return key;
}

function envKey() {
  const explicit = String(process.env.VAULT_KEY || '').trim();
  if (explicit) {
    const decoded = Buffer.from(explicit, 'base64url');
    if (decoded.length === 32) return decoded;
  }
  const secret = String(process.env.SESSION_SECRET || '').trim();
  if (secret) {
    return crypto.createHmac('sha256', secret).update('zunder-vault').digest();
  }
  return null;
}

export async function initStorage() {
  if (blobStore) {
    secretKey = envKey();
    if (!secretKey) throw new Error('SESSION_SECRET ou VAULT_KEY ausente para o cofre.');
    return;
  }
  secretKey = await loadKey();
  await ensureDirs();
}

function key() {
  if (!secretKey) throw new Error('Storage not initialized');
  return secretKey;
}

function encrypt(plain, aad) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return {
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: encrypted.toString('base64'),
  };
}

function decrypt(payload, aad) {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key(),
    Buffer.from(payload.iv, 'base64'),
  );
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(Buffer.from(payload.tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(payload.data, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

export function hashDevice(deviceId) {
  return crypto.createHmac('sha256', key()).update(String(deviceId)).digest('hex');
}

function vaultKey(deviceHash) {
  return `zunder:vault:${deviceHash}`;
}

function historyKey(accountId) {
  const id = String(accountId || '').replace(/\D/g, '').slice(0, 20);
  return `zunder:history:${id || 'anon'}`;
}

function parseEntries(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function readVaultFile() {
  await ensureDirs();
  try {
    const raw = await fs.readFile(VAULT_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.entries) ? parsed : { entries: [] };
  } catch (error) {
    if (error.code === 'ENOENT') return { entries: [] };
    throw error;
  }
}

function writeVaultFile(vault) {
  writeChain = writeChain.then(async () => {
    const temp = `${VAULT_FILE}.${process.pid}.tmp`;
    await fs.writeFile(temp, JSON.stringify(vault, null, 2), { mode: 0o600 });
    await fs.rename(temp, VAULT_FILE);
  }).catch(() => {});
  return writeChain;
}

async function readVaultForDevice(deviceHash) {
  if (blobStore) return parseEntries(await blobStore.get(vaultKey(deviceHash)));
  const vault = await readVaultFile();
  return vault.entries.filter((entry) => entry.deviceHash === deviceHash);
}

async function writeVaultForDevice(deviceHash, entries) {
  if (blobStore) {
    if (!entries.length) {
      await blobStore.del(vaultKey(deviceHash));
      return;
    }
    await blobStore.set(vaultKey(deviceHash), JSON.stringify(entries), { ex: VAULT_TTL_SECONDS });
    return;
  }
  await writeVaultFile({
    entries: (await readVaultFile()).entries
      .filter((entry) => entry.deviceHash !== deviceHash)
      .concat(entries),
  });
}

function sanitizeProfile(profile) {
  return {
    id: String(profile.id || '').replace(/\D/g, '').slice(0, 20),
    username: String(profile.username || '').slice(0, 64),
    name: String(profile.name || profile.username || '').slice(0, 100),
    avatar: typeof profile.avatar === 'string' ? profile.avatar.slice(0, 64) : null,
    discriminator: String(profile.discriminator || '0').slice(0, 4),
  };
}

export async function listAccounts(deviceId) {
  const deviceHash = hashDevice(deviceId);
  const entries = await readVaultForDevice(deviceHash);
  return entries
    .sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)))
    .map((entry) => sanitizeProfile(entry.profile));
}

export async function saveAccount(deviceId, profile, credential) {
  const deviceHash = hashDevice(deviceId);
  const clean = sanitizeProfile(profile);
  const aad = `${deviceHash}:${clean.id}`;
  const entries = await readVaultForDevice(deviceHash);
  const next = entries.filter((entry) => entry.profile?.id !== clean.id);
  next.push({
    deviceHash,
    profile: clean,
    credential: encrypt(credential, aad),
    savedAt: new Date().toISOString(),
  });
  await writeVaultForDevice(deviceHash, next);
  return clean;
}

export async function getAccountCredential(deviceId, accountId) {
  const deviceHash = hashDevice(deviceId);
  const id = String(accountId || '').replace(/\D/g, '').slice(0, 20);
  const entries = await readVaultForDevice(deviceHash);
  const entry = entries.find((item) => item.profile?.id === id);
  if (!entry) return null;
  try {
    return {
      profile: sanitizeProfile(entry.profile),
      credential: decrypt(entry.credential, `${deviceHash}:${id}`),
    };
  } catch {
    return null;
  }
}

export async function removeAccount(deviceId, accountId) {
  const deviceHash = hashDevice(deviceId);
  const id = String(accountId || '').replace(/\D/g, '').slice(0, 20);
  const entries = await readVaultForDevice(deviceHash);
  const next = entries.filter((entry) => entry.profile?.id !== id);
  if (next.length !== entries.length) await writeVaultForDevice(deviceHash, next);
}

export async function clearAccounts(deviceId) {
  const deviceHash = hashDevice(deviceId);
  const entries = await readVaultForDevice(deviceHash);
  if (entries.length) await writeVaultForDevice(deviceHash, []);
}

async function readHistoryFile(accountId) {
  try {
    const raw = await fs.readFile(historyFile(accountId), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function historyFile(accountId) {
  const id = String(accountId || '').replace(/\D/g, '').slice(0, 20);
  return path.join(HISTORY_DIR, `${id || 'anon'}.json`);
}

export async function readHistory(accountId) {
  if (blobStore) return parseEntries(await blobStore.get(historyKey(accountId)));
  return readHistoryFile(accountId);
}

export async function writeHistory(accountId, entries) {
  const list = Array.isArray(entries) ? entries.slice(0, 30) : [];
  if (blobStore) {
    await blobStore.set(historyKey(accountId), JSON.stringify(list), { ex: HISTORY_TTL_SECONDS });
    return list;
  }
  await ensureDirs();
  const temp = `${historyFile(accountId)}.${process.pid}.tmp`;
  await fs.writeFile(temp, JSON.stringify(list, null, 2), { mode: 0o600 });
  await fs.rename(temp, historyFile(accountId));
  return list;
}

export async function addHistory(accountId, entry) {
  const list = await readHistory(accountId);
  const next = [entry, ...list].slice(0, 30);
  await writeHistory(accountId, next);
  return next;
}

export async function updateHistory(accountId, entryId, patch) {
  const list = await readHistory(accountId);
  const next = list.map((entry) => (
    entry.id === entryId ? { ...entry, ...patch } : entry
  ));
  await writeHistory(accountId, next);
  return next;
}
