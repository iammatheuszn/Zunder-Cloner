import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'backend', 'data'));
const VAULT_FILE = path.join(DATA_DIR, 'vault.json');
const SECRET_FILE = path.join(DATA_DIR, 'secret.key');
const HISTORY_DIR = path.join(DATA_DIR, 'history');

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

export async function initStorage() {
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

async function readVault() {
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

function writeVault(vault) {
  writeChain = writeChain.then(async () => {
    const temp = `${VAULT_FILE}.${process.pid}.tmp`;
    await fs.writeFile(temp, JSON.stringify(vault, null, 2), { mode: 0o600 });
    await fs.rename(temp, VAULT_FILE);
  }).catch(() => {});
  return writeChain;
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
  const vault = await readVault();
  return vault.entries
    .filter((entry) => entry.deviceHash === deviceHash)
    .sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)))
    .map((entry) => sanitizeProfile(entry.profile));
}

export async function saveAccount(deviceId, profile, credential) {
  const deviceHash = hashDevice(deviceId);
  const clean = sanitizeProfile(profile);
  const aad = `${deviceHash}:${clean.id}`;
  const vault = await readVault();
  vault.entries = vault.entries.filter(
    (entry) => !(entry.deviceHash === deviceHash && entry.profile?.id === clean.id),
  );
  vault.entries.push({
    deviceHash,
    profile: clean,
    credential: encrypt(credential, aad),
    savedAt: new Date().toISOString(),
  });
  await writeVault(vault);
  return clean;
}

export async function getAccountCredential(deviceId, accountId) {
  const deviceHash = hashDevice(deviceId);
  const id = String(accountId || '').replace(/\D/g, '').slice(0, 20);
  const vault = await readVault();
  const entry = vault.entries.find(
    (item) => item.deviceHash === deviceHash && item.profile?.id === id,
  );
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
  const vault = await readVault();
  const before = vault.entries.length;
  vault.entries = vault.entries.filter(
    (entry) => !(entry.deviceHash === deviceHash && entry.profile?.id === id),
  );
  if (vault.entries.length !== before) await writeVault(vault);
}

export async function clearAccounts(deviceId) {
  const deviceHash = hashDevice(deviceId);
  const vault = await readVault();
  const before = vault.entries.length;
  vault.entries = vault.entries.filter((entry) => entry.deviceHash !== deviceHash);
  if (vault.entries.length !== before) await writeVault(vault);
}

function historyFile(accountId) {
  const id = String(accountId || '').replace(/\D/g, '').slice(0, 20);
  return path.join(HISTORY_DIR, `${id || 'anon'}.json`);
}

export async function readHistory(accountId) {
  try {
    const raw = await fs.readFile(historyFile(accountId), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    return [];
  }
}

export async function writeHistory(accountId, entries) {
  await ensureDirs();
  const list = Array.isArray(entries) ? entries.slice(0, 30) : [];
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
