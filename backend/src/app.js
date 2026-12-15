import express from 'express';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createSession,
  destroySession,
  ensureDevice,
  getSession,
  requireAuth,
} from './sessions.js';
import {
  addHistory,
  clearAccounts,
  getAccountCredential,
  initStorage,
  listAccounts,
  readHistory,
  removeAccount,
  saveAccount,
} from './storage.js';
import {
  DiscordError,
  emojiUrl,
  fetchGuild,
  fetchGuildChannels,
  fetchGuildEmojis,
  fetchUserGuilds,
  guildBannerUrl,
  guildIconUrl,
  hasManagePermission,
  normalizeGuild,
  normalizeProfile,
  validateCredential,
} from './discord.js';
import { createGuildTemplate, getJob, startClone } from './clone.js';
import { exportWebsite } from './websiteExport.js';
import { createZip, safeName } from './zip.js';
import {
  DEMO,
  DEMO_BANNER,
  DEMO_BANNER_DATA,
  DEMO_EMOJIS,
  DEMO_GUILDS,
  DEMO_ICON,
  DEMO_ICON_DATA,
  DEMO_PROFILE,
  isDemoAccount,
  isDemoCredential,
  solidPng,
} from './demo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..', '..');
const distDir = path.resolve(projectRoot, 'frontend', 'dist');
await initStorage();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const DEV_ORIGINS = new Set([
  'http://127.0.0.1:5600',
  'http://localhost:5600',
  'http://127.0.0.1:5601',
  'http://localhost:5601',
]);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://cdn.discordapp.com; font-src 'self'; connect-src 'self'; worker-src 'self'",
  );
  if (process.env.ENABLE_HSTS === '1') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }
  next();
});

app.use(express.json({ limit: '128kb', strict: true }));

function sameOriginAllowed(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  const host = req.headers.host;
  if (DEV_ORIGINS.has(origin)) return true;
  if (process.env.APP_ORIGIN && origin === process.env.APP_ORIGIN) return true;
  if (host && (origin === `http://${host}` || origin === `https://${host}`)) return true;
  return false;
}

app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !sameOriginAllowed(req)) {
    res.status(403).json({ error: 'origin_not_allowed' });
    return;
  }
  req.deviceId = ensureDevice(req, res);
  next();
});

const loginAttempts = new Map();
const exportAttempts = new Map();

async function rateLimit(store, key, max, windowMs) {
  const now = Date.now();
  const entry = store === 'login' ? loginAttempts.get(key) : exportAttempts.get(key);
  const bucket = store === 'login' ? loginAttempts : exportAttempts;
  if (!entry || entry.resetAt <= now) {
    bucket.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= max) return false;
  entry.count += 1;
  return true;
}

setInterval(() => {
  const now = Date.now();
  for (const store of [loginAttempts, exportAttempts]) {
    for (const [key, entry] of store) {
      if (entry.resetAt <= now) store.delete(key);
    }
  }
}, 1000 * 60 * 5).unref();

function fail(res, status, error, extra = {}) {
  res.status(status).json({ error, ...extra });
}

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function sendZip(res, archive, filename) {
  const safeFile = String(filename || 'zunder.zip').replace(/[^A-Za-z0-9._-]/g, '_');
  res.status(200);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFile}"`);
  res.setHeader('Cache-Control', 'no-store');
  const stream = Readable.from((function* chunks() {
    for (let offset = 0; offset < archive.length; offset += 64 * 1024) {
      yield archive.subarray(offset, offset + 64 * 1024);
    }
  })());
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

function sessionPayload(profile, guilds, history) {
  const normalized = guilds.map(normalizeGuild);
  return {
    profile,
    guilds: normalized,
    history,
    metrics: {
      connected: normalized.length,
      managed: normalized.filter(hasManagePermission).length,
      historyCount: history.length,
    },
  };
}

async function loadAccountData(profile, credential, demo) {
  const guilds = demo ? DEMO_GUILDS : await fetchUserGuilds(credential);
  const history = await readHistory(profile.id);
  return sessionPayload(
    demo ? DEMO_PROFILE : normalizeProfile(profile),
    Array.isArray(guilds) ? guilds : [],
    history,
  );
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, demo: DEMO });
});

app.get('/api/accounts', asyncRoute(async (req, res) => {
  const accounts = await listAccounts(req.deviceId);
  res.json({ accounts });
}));

app.get('/api/session', asyncRoute(async (req, res) => {
  const session = await getSession(req);
  if (!session) {
    res.json({ authenticated: false });
    return;
  }
  try {
    const payload = await loadAccountData(session.profile, session.credential, isDemoAccount(session.accountId));
    res.json({ authenticated: true, ...payload });
  } catch (error) {
    if (error instanceof DiscordError && (error.status === 401 || error.status === 403)) {
      await destroySession(req, res);
      res.json({ authenticated: false });
      return;
    }
    fail(res, 502, 'discord_unavailable');
  }
}));

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (!(await rateLimit('login', ip, 12, 1000 * 60 * 5))) {
    fail(res, 429, 'too_many_attempts');
    return;
  }
  const credential = String(req.body?.credential || '').trim();
  const save = Boolean(req.body?.save);
  if (!credential) {
    fail(res, 400, 'missing_credential');
    return;
  }

  try {
    if (isDemoCredential(credential)) {
      await createSession(res, {
        accountId: DEMO_PROFILE.id,
        credential,
        profile: DEMO_PROFILE,
      });
      if (save) await saveAccount(req.deviceId, DEMO_PROFILE, credential);
      else await removeAccount(req.deviceId, DEMO_PROFILE.id);
      const history = await readHistory(DEMO_PROFILE.id);
      const accounts = await listAccounts(req.deviceId);
      res.json({ authenticated: true, ...sessionPayload(DEMO_PROFILE, DEMO_GUILDS, history), accounts });
      return;
    }

    const user = await validateCredential(credential);
    if (!user) {
      fail(res, 401, 'invalid_credential');
      return;
    }
    const profile = normalizeProfile(user);
    const guilds = await fetchUserGuilds(credential);
    if (!Array.isArray(guilds)) {
      fail(res, 502, 'guilds_unavailable');
      return;
    }
    await createSession(res, { accountId: profile.id, credential, profile });
    if (save) await saveAccount(req.deviceId, profile, credential);
    else await removeAccount(req.deviceId, profile.id);
    const history = await readHistory(profile.id);
    const accounts = await listAccounts(req.deviceId);
    res.json({ authenticated: true, ...sessionPayload(profile, guilds, history), accounts });
  } catch (error) {
    if (error instanceof DiscordError && error.status === 401) {
      fail(res, 401, 'invalid_credential');
      return;
    }
    fail(res, 502, 'discord_unavailable');
  }
}));

app.post('/api/auth/restore', asyncRoute(async (req, res) => {
  const accountId = String(req.body?.accountId || '').replace(/\D/g, '').slice(0, 20);
  if (!accountId) {
    fail(res, 400, 'missing_account');
    return;
  }
  if (isDemoAccount(accountId)) {
    await createSession(res, {
      accountId: DEMO_PROFILE.id,
      credential: 'demo',
      profile: DEMO_PROFILE,
    });
    const history = await readHistory(DEMO_PROFILE.id);
    const accounts = await listAccounts(req.deviceId);
    res.json({ authenticated: true, ...sessionPayload(DEMO_PROFILE, DEMO_GUILDS, history), accounts });
    return;
  }
  const saved = await getAccountCredential(req.deviceId, accountId);
  if (!saved) {
    fail(res, 404, 'account_not_found');
    return;
  }
  try {
    const user = await validateCredential(saved.credential);
    if (!user || String(user.id) !== accountId) {
      await removeAccount(req.deviceId, accountId);
      fail(res, 401, 'invalid_credential');
      return;
    }
    const profile = normalizeProfile(user);
    const guilds = await fetchUserGuilds(saved.credential);
    await createSession(res, { accountId: profile.id, credential: saved.credential, profile });
    const history = await readHistory(profile.id);
    const accounts = await listAccounts(req.deviceId);
    res.json({ authenticated: true, ...sessionPayload(profile, guilds, history), accounts });
  } catch (error) {
    if (error instanceof DiscordError && error.status === 401) {
      await removeAccount(req.deviceId, accountId);
      fail(res, 401, 'invalid_credential');
      return;
    }
    fail(res, 502, 'discord_unavailable');
  }
}));

app.post('/api/auth/logout', asyncRoute(async (req, res) => {
  await destroySession(req, res);
  res.json({ ok: true });
}));

app.delete('/api/accounts', asyncRoute(async (req, res) => {
  await clearAccounts(req.deviceId);
  await destroySession(req, res);
  res.json({ ok: true });
}));

app.delete('/api/accounts/:accountId', asyncRoute(async (req, res) => {
  const accountId = String(req.params.accountId || '').replace(/\D/g, '').slice(0, 20);
  const session = await getSession(req);
  await removeAccount(req.deviceId, accountId);
  if (session && session.accountId === accountId) await destroySession(req, res);
  res.json({ ok: true });
}));

app.get('/api/guilds', requireAuth, async (req, res) => {
  try {
    const guilds = isDemoAccount(req.session.accountId)
      ? DEMO_GUILDS
      : await fetchUserGuilds(req.session.credential);
    res.json({ guilds: (Array.isArray(guilds) ? guilds : []).map(normalizeGuild) });
  } catch {
    fail(res, 502, 'guilds_unavailable');
  }
});

app.get('/api/guilds/:guildId', requireAuth, async (req, res) => {
  const guildId = String(req.params.guildId || '').replace(/\D/g, '').slice(0, 20);
  if (!guildId) {
    fail(res, 400, 'invalid_guild');
    return;
  }
  try {
    const guild = isDemoAccount(req.session.accountId)
      ? DEMO_GUILDS.find((item) => item.id === guildId) || null
      : await fetchGuild(req.session.credential, guildId);
    if (!guild) {
      fail(res, 404, 'guild_not_found');
      return;
    }
    res.json({
      guild: {
        ...normalizeGuild(guild),
        roles: (guild.roles || []).map((role) => ({
          id: String(role.id),
          name: String(role.name),
          color: Number(role.color || 0),
          hoist: Boolean(role.hoist),
          mentionable: Boolean(role.mentionable),
          permissions: String(role.permissions || '0'),
          position: Number(role.position || 0),
        })),
      },
    });
  } catch {
    fail(res, 502, 'guild_unavailable');
  }
});

app.get('/api/guilds/:guildId/channels', requireAuth, async (req, res) => {
  const guildId = String(req.params.guildId || '').replace(/\D/g, '').slice(0, 20);
  try {
    const channels = isDemoAccount(req.session.accountId)
      ? []
      : await fetchGuildChannels(req.session.credential, guildId);
    res.json({ channels: Array.isArray(channels) ? channels : [] });
  } catch {
    fail(res, 502, 'channels_unavailable');
  }
});

app.get('/api/guilds/:guildId/branding', requireAuth, async (req, res) => {
  const guildId = String(req.params.guildId || '').replace(/\D/g, '').slice(0, 20);
  if (isDemoAccount(req.session.accountId)) {
    const guild = DEMO_GUILDS.find((item) => item.id === guildId);
    if (!guild) {
      fail(res, 404, 'guild_not_found');
      return;
    }
    res.json({
      guild: { ...guild, iconUrl: DEMO_ICON_DATA, bannerUrl: DEMO_BANNER_DATA },
    });
    return;
  }
  try {
    const guild = await fetchGuild(req.session.credential, guildId);
    res.json({
      guild: {
        ...normalizeGuild(guild),
        iconUrl: guildIconUrl(guild, 1024, guild.icon?.startsWith('a_') ? 'gif' : 'png'),
        bannerUrl: guildBannerUrl(guild, 1024),
      },
    });
  } catch {
    fail(res, 502, 'guild_unavailable');
  }
});

app.get('/api/guilds/:guildId/emojis', requireAuth, async (req, res) => {
  const guildId = String(req.params.guildId || '').replace(/\D/g, '').slice(0, 20);
  if (isDemoAccount(req.session.accountId)) {
    res.json({ emojis: DEMO_EMOJIS });
    return;
  }
  try {
    const emojis = await fetchGuildEmojis(req.session.credential, guildId);
    if (!Array.isArray(emojis)) {
      fail(res, 502, 'invalid_emoji_list');
      return;
    }
    const list = emojis
      .filter((emoji) => (
        emoji
        && typeof emoji.id === 'string'
        && /^\d{17,20}$/.test(emoji.id)
        && typeof emoji.name === 'string'
        && (emoji.animated === undefined || typeof emoji.animated === 'boolean')
      ))
      .map((emoji) => ({
        id: emoji.id,
        name: emoji.name,
        animated: Boolean(emoji.animated),
        url: emojiUrl(emoji, 128),
      }));
    res.json({ emojis: list });
  } catch (error) {
    fail(res, error instanceof DiscordError && error.status === 403 ? 403 : 502, 'emojis_unavailable');
  }
});

async function fetchBinary(url, maxBytes = 5 * 1024 * 1024) {
  const response = await fetch(url, {
    credentials: 'omit',
    headers: { 'User-Agent': 'ZunderApps/1.0' },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const length = Number(response.headers.get('content-length') || 0);
  if (length > maxBytes) throw new Error('Arquivo grande demais');
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > maxBytes) throw new Error('Arquivo grande demais');
  return {
    buffer,
    contentType: response.headers.get('content-type') || '',
  };
}

app.post('/api/guilds/:guildId/emojis/export', requireAuth, async (req, res) => {
  const guildId = String(req.params.guildId || '').replace(/\D/g, '').slice(0, 20);
  const key = `${req.session.accountId}:emojis`;
  if (!(await rateLimit('export', `${key}:emojis`, 12, 1000 * 60 * 10))) {
    fail(res, 429, 'too_many_exports');
    return;
  }
  try {
    let emojis;
    if (isDemoAccount(req.session.accountId)) {
      emojis = DEMO_EMOJIS;
    } else {
      const list = await fetchGuildEmojis(req.session.credential, guildId);
      emojis = (Array.isArray(list) ? list : [])
        .filter((emoji) => emoji && typeof emoji.id === 'string' && /^\d{17,20}$/.test(emoji.id))
        .map((emoji) => ({
          id: emoji.id,
          name: String(emoji.name || 'emoji'),
          animated: Boolean(emoji.animated),
          url: emojiUrl(emoji, 128),
        }));
    }
    const entries = [];
    const colors = [
      [119, 66, 219, 255],
      [34, 197, 94, 255],
      [236, 72, 153, 255],
      [245, 158, 11, 255],
      [59, 130, 246, 255],
      [168, 85, 247, 255],
    ];
    for (let index = 0; index < emojis.length; index += 1) {
      const emoji = emojis[index];
      try {
        let buffer;
        if (isDemoAccount(req.session.accountId)) {
          buffer = solidPng(128, 128, colors[index % colors.length]);
        } else {
          const image = await fetchBinary(emoji.url, 3 * 1024 * 1024);
          buffer = image.buffer;
        }
        const extension = emoji.animated ? 'gif' : 'png';
        entries.push({
          name: `${safeName(emoji.name, 'emoji')}-${emoji.id}.${extension}`,
          bytes: buffer,
        });
      } catch {}
    }
    if (!entries.length) {
      fail(res, 404, 'no_emojis');
      return;
    }
    const archive = createZip(entries);
    sendZip(res, archive, 'zunder.zip');
  } catch (error) {
    fail(res, error instanceof DiscordError && error.status === 403 ? 403 : 502, 'emoji_export_failed');
  }
});

app.post('/api/guilds/:guildId/branding/export', requireAuth, async (req, res) => {
  const guildId = String(req.params.guildId || '').replace(/\D/g, '').slice(0, 20);
  const key = `${req.session.accountId}:branding`;
  if (!(await rateLimit('export', `${key}:branding`, 12, 1000 * 60 * 10))) {
    fail(res, 429, 'too_many_exports');
    return;
  }
  try {
    if (isDemoAccount(req.session.accountId)) {
      const archive = createZip([
        { name: 'logo.png', bytes: DEMO_ICON },
        { name: 'banner.png', bytes: DEMO_BANNER },
      ]);
      sendZip(res, archive, 'zunder.zip');
      return;
    }
    const guild = await fetchGuild(req.session.credential, guildId);
    const images = [];
    if (guild.icon) {
      const extension = String(guild.icon).startsWith('a_') ? 'gif' : 'png';
      images.push({ name: `logo.${extension}`, url: guildIconUrl(guild, 1024, extension) });
    }
    if (guild.banner) {
      const extension = String(guild.banner).startsWith('a_') ? 'gif' : 'png';
      images.push({ name: `banner.${extension}`, url: guildBannerUrl(guild, 1024) });
    }
    const entries = [];
    for (const image of images) {
      if (!image.url) continue;
      try {
        const downloaded = await fetchBinary(image.url, 8 * 1024 * 1024);
        entries.push({ name: image.name, bytes: downloaded.buffer });
      } catch {}
    }
    if (!entries.length) {
      fail(res, 404, 'no_branding');
      return;
    }
    const archive = createZip(entries);
    sendZip(res, archive, 'zunder.zip');
  } catch {
    fail(res, 502, 'branding_export_failed');
  }
});

app.post('/api/guilds/:guildId/template', requireAuth, async (req, res) => {
  const guildId = String(req.params.guildId || '').replace(/\D/g, '').slice(0, 20);
  if (isDemoAccount(req.session.accountId)) {
    res.json({ code: 'zunderdemo' });
    return;
  }
  try {
    const code = await createGuildTemplate(req.session.credential, guildId);
    res.json({ code });
  } catch (error) {
    if (error.status === 409) {
      fail(res, 409, 'stale_template');
      return;
    }
    fail(res, 502, 'template_unavailable');
  }
});

app.get('/api/history', requireAuth, asyncRoute(async (req, res) => {
  const history = await readHistory(req.session.accountId);
  res.json({ entries: history });
}));

app.post('/api/clone', requireAuth, async (req, res) => {
  const originId = String(req.body?.originId || '').replace(/\D/g, '').slice(0, 20);
  const destinationId = String(req.body?.destinationId || '').replace(/\D/g, '').slice(0, 20);
  const rawOptions = req.body?.options || {};
  const options = {
    channels: Boolean(rawOptions.channels),
    roles: Boolean(rawOptions.roles),
    categories: Boolean(rawOptions.categories),
    permissions: Boolean(rawOptions.permissions),
    topics: Boolean(rawOptions.topics),
    slowmode: Boolean(rawOptions.slowmode),
    voice: Boolean(rawOptions.voice),
    roleAppearance: Boolean(rawOptions.roleAppearance),
    branding: Boolean(rawOptions.branding),
    customName: rawOptions.customName === null || rawOptions.customName === undefined
      ? null
      : String(rawOptions.customName).slice(0, 100),
  };
  if (!originId || !destinationId) {
    fail(res, 400, 'missing_servers');
    return;
  }
  try {
    let originGuild = null;
    let destinationGuild = null;
    if (isDemoAccount(req.session.accountId)) {
      originGuild = DEMO_GUILDS.find((guild) => guild.id === originId) || null;
      destinationGuild = DEMO_GUILDS.find((guild) => guild.id === destinationId) || null;
    } else {
      [originGuild, destinationGuild] = await Promise.all([
        fetchGuild(req.session.credential, originId).catch(() => null),
        fetchGuild(req.session.credential, destinationId).catch(() => null),
      ]);
    }
    const { jobId } = await startClone({
      accountId: req.session.accountId,
      credential: req.session.credential,
      originId,
      destinationId,
      options,
      demo: isDemoAccount(req.session.accountId),
      originGuild,
      destinationGuild,
    });
    res.status(202).json({ jobId });
  } catch (error) {
    fail(res, error.status || 502, error.status ? 'clone_rejected' : 'clone_failed', {
      message: error.message,
    });
  }
});

app.get('/api/clone/:jobId', requireAuth, asyncRoute(async (req, res) => {
  const job = await getJob(req.params.jobId, req.session.accountId);
  if (!job) {
    fail(res, 404, 'clone_not_found');
    return;
  }
  res.json(job);
}));

app.post('/api/website-export', requireAuth, async (req, res) => {
  const key = `${req.session.accountId}:website`;
  if (!(await rateLimit('export', `${key}:website`, 10, 1000 * 60 * 10))) {
    fail(res, 429, 'too_many_exports');
    return;
  }
  const url = String(req.body?.url || '').trim();
  if (!url) {
    fail(res, 400, 'missing_url');
    return;
  }
  try {
    const result = await exportWebsite(url);
    res.setHeader('X-Export-Found', String(result.found));
    res.setHeader('X-Export-Downloaded', String(result.downloaded));
    sendZip(res, result.archive, `${result.hostname}.zip`);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Falha ao montar o ZIP.';
    fail(res, /limite|não é público|porta 443|HTTPS|HTML|resolver|redirecion/i.test(message) ? 400 : 502, 'website_export_failed', {
      message,
    });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'not_found' });
});

app.use((error, _req, res, _next) => {
  if (error?.type === 'entity.too.large') {
    res.status(413).json({ error: 'payload_too_large' });
    return;
  }
  res.status(500).json({ error: 'server_error' });
});

if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, {
    index: 'index.html',
    maxAge: '1h',
    setHeaders(res, filePath) {
      if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-store');
    },
  }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

export default app;
