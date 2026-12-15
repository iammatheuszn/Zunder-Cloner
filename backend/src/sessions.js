import crypto from 'node:crypto';
import { blobStore } from './store.js';

const SESSION_COOKIE = 'zd_session';
const DEVICE_COOKIE = 'zd_device';
const SESSION_TTL_SECONDS = 60 * 60 * 12;
const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;
const sessions = new Map();

function loadSecret() {
  const raw = String(process.env.SESSION_SECRET || '').trim();
  if (raw) {
    const decoded = Buffer.from(raw, 'base64url');
    if (decoded.length >= 32) return decoded.subarray(0, 32);
    const utf8 = Buffer.from(raw, 'utf8');
    if (utf8.length >= 32) return utf8.subarray(0, 32);
    throw new Error('SESSION_SECRET precisa ter pelo menos 32 bytes.');
  }
  if (process.env.VERCEL) throw new Error('SESSION_SECRET ausente na Vercel.');
  return crypto.randomBytes(32);
}

const SESSION_SECRET = loadSecret();
const SESSION_KEY = crypto.createHmac('sha256', SESSION_SECRET).update('zunder-session').digest();

function parseCookies(header) {
  const cookies = {};
  if (!header) return cookies;
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    if (!name) continue;
    const value = part.slice(index + 1).trim();
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = value;
    }
  }
  return cookies;
}

function sign(value) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('base64url');
}

function secureCookies() {
  return process.env.COOKIE_SECURE === '1' || Boolean(process.env.VERCEL);
}

function cookieOptions(maxAge) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: secureCookies(),
    path: '/',
    maxAge,
  };
}

function encryptSession(session, id) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', SESSION_KEY, iv);
  cipher.setAAD(Buffer.from(id, 'utf8'));
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(session), 'utf8'),
    cipher.final(),
  ]);
  return JSON.stringify({
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: encrypted.toString('base64'),
  });
}

function decryptSession(payload, id) {
  try {
    const parsed = JSON.parse(payload);
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      SESSION_KEY,
      Buffer.from(parsed.iv, 'base64'),
    );
    decipher.setAAD(Buffer.from(id, 'utf8'));
    decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(parsed.data, 'base64')),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString('utf8'));
  } catch {
    return null;
  }
}

function sessionKey(id) {
  return `zunder:session:${id}`;
}

async function storeSession(session) {
  if (blobStore) {
    await blobStore.set(sessionKey(session.id), encryptSession(session, session.id), {
      ex: SESSION_TTL_SECONDS,
    });
    return;
  }
  sessions.set(session.id, session);
}

async function removeSession(id) {
  sessions.delete(id);
  if (blobStore) await blobStore.del(sessionKey(id));
}

export function ensureDevice(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  let deviceId = cookies[DEVICE_COOKIE];
  if (!deviceId || !/^[A-Za-z0-9_-]{32,128}$/.test(deviceId)) {
    deviceId = crypto.randomBytes(32).toString('base64url');
    res.cookie(DEVICE_COOKIE, deviceId, cookieOptions(1000 * 60 * 60 * 24 * 365));
  }
  return deviceId;
}

export async function createSession(res, { accountId, credential, profile }) {
  const id = crypto.randomBytes(32).toString('base64url');
  const session = {
    id,
    accountId: String(accountId),
    credential,
    profile,
    createdAt: Date.now(),
    lastSeen: Date.now(),
  };
  await storeSession(session);
  res.cookie(SESSION_COOKIE, `${id}.${sign(id)}`, cookieOptions(SESSION_TTL_MS));
  return id;
}

export async function getSession(req) {
  const cookies = parseCookies(req.headers.cookie);
  const raw = cookies[SESSION_COOKIE];
  if (!raw) return null;
  const [id, signature] = raw.split('.');
  if (!id || !signature) return null;
  const expected = sign(id);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return null;

  let session;
  if (blobStore) {
    const payload = await blobStore.get(sessionKey(id));
    if (!payload) return null;
    session = decryptSession(payload, id);
  } else {
    session = sessions.get(id) || null;
  }
  if (!session) return null;
  if (Date.now() - session.createdAt > SESSION_TTL_MS) {
    await removeSession(id);
    return null;
  }
  session.lastSeen = Date.now();
  return session;
}

export async function destroySession(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  const raw = cookies[SESSION_COOKIE];
  if (raw) {
    const [id] = raw.split('.');
    if (id) await removeSession(id);
  }
  res.clearCookie(SESSION_COOKIE, cookieOptions(0));
}

export async function requireAuth(req, res, next) {
  try {
    const session = await getSession(req);
    if (!session) {
      res.status(401).json({ error: 'not_authenticated' });
      return;
    }
    req.session = session;
    next();
  } catch (error) {
    next(error);
  }
}

export function getDeviceId(req) {
  return parseCookies(req.headers.cookie)[DEVICE_COOKIE] || null;
}

export function cleanupSessions() {
  if (blobStore) return;
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (now - session.createdAt > SESSION_TTL_MS) sessions.delete(id);
  }
}
