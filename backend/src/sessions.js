import crypto from 'node:crypto';

const SESSION_COOKIE = 'zd_session';
const DEVICE_COOKIE = 'zd_device';
const SESSION_SECRET = crypto.randomBytes(32);
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;
const sessions = new Map();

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

function cookieOptions(maxAge) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === '1',
    path: '/',
    maxAge,
  };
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

export function createSession(res, { accountId, credential, profile }) {
  const id = crypto.randomBytes(32).toString('base64url');
  sessions.set(id, {
    id,
    accountId: String(accountId),
    credential,
    profile,
    createdAt: Date.now(),
    lastSeen: Date.now(),
  });
  res.cookie(SESSION_COOKIE, `${id}.${sign(id)}`, cookieOptions(SESSION_TTL_MS));
  return id;
}

export function getSession(req) {
  const cookies = parseCookies(req.headers.cookie);
  const raw = cookies[SESSION_COOKIE];
  if (!raw) return null;
  const [id, signature] = raw.split('.');
  if (!id || !signature) return null;
  const expected = sign(id);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return null;
  const session = sessions.get(id);
  if (!session) return null;
  if (Date.now() - session.createdAt > SESSION_TTL_MS) {
    sessions.delete(id);
    return null;
  }
  session.lastSeen = Date.now();
  return session;
}

export function destroySession(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  const raw = cookies[SESSION_COOKIE];
  if (raw) {
    const [id] = raw.split('.');
    if (id) sessions.delete(id);
  }
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

export function requireAuth(req, res, next) {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: 'not_authenticated' });
    return;
  }
  req.session = session;
  next();
}

export function getDeviceId(req) {
  return parseCookies(req.headers.cookie)[DEVICE_COOKIE] || null;
}

export function cleanupSessions() {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (now - session.createdAt > SESSION_TTL_MS) sessions.delete(id);
  }
}
