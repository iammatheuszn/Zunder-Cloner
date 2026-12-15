const API_BASE = 'https://discord.com/api/v10';
const USER_AGENT = 'ZunderApps/1.0 (private backend)';

export class DiscordError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = 'DiscordError';
    this.status = status;
    this.body = body;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function discordFetch(token, path, options = {}, attempt = 0) {
  const url = path.startsWith('http') ? path : `${API_BASE}${path}`;
  const headers = {
    Authorization: token,
    'User-Agent': USER_AGENT,
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {}),
  };
  const response = await fetch(url, {
    ...options,
    headers,
    signal: options.signal || AbortSignal.timeout(20000),
  });

  if (response.status === 429 && attempt < 3) {
    let retryAfter = 1;
    try {
      const body = await response.clone().json();
      retryAfter = Math.min(10, Math.max(0.25, Number(body.retry_after) || 1));
    } catch {}
    await sleep(retryAfter * 1000);
    return discordFetch(token, path, options, attempt + 1);
  }

  return response;
}

export async function discordJson(token, path, options = {}) {
  const response = await discordFetch(token, path, options);
  let body = null;
  const text = await response.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  if (!response.ok) {
    throw new DiscordError(
      typeof body === 'object' && body?.message ? body.message : `Discord HTTP ${response.status}`,
      response.status,
      body,
    );
  }
  return body;
}

export async function validateCredential(credential) {
  const response = await discordFetch(credential, '/users/@me');
  if (response.status === 401) return null;
  if (!response.ok) {
    throw new DiscordError(`Falha ao validar a credencial (HTTP ${response.status})`, response.status);
  }
  return response.json();
}

export async function fetchUserGuilds(credential) {
  return discordJson(credential, '/users/@me/guilds');
}

export async function fetchGuild(credential, guildId) {
  return discordJson(credential, `/guilds/${guildId}`);
}

export async function fetchGuildChannels(credential, guildId) {
  return discordJson(credential, `/guilds/${guildId}/channels`);
}

export async function fetchGuildRoles(credential, guildId) {
  const guild = await fetchGuild(credential, guildId);
  return Array.isArray(guild?.roles) ? guild.roles : [];
}

export async function fetchGuildEmojis(credential, guildId) {
  return discordJson(credential, `/guilds/${guildId}/emojis`);
}

export function normalizeProfile(user) {
  return {
    id: String(user.id),
    username: String(user.username || ''),
    name: String(user.global_name || user.username || ''),
    avatar: typeof user.avatar === 'string' ? user.avatar : null,
    discriminator: String(user.discriminator || '0'),
  };
}

export function normalizeGuild(guild) {
  return {
    id: String(guild.id),
    name: String(guild.name || ''),
    icon: typeof guild.icon === 'string' ? guild.icon : null,
    banner: typeof guild.banner === 'string' ? guild.banner : null,
    owner: Boolean(guild.owner),
    permissions: typeof guild.permissions === 'string' ? guild.permissions : '0',
  };
}

export function hasManagePermission(guild) {
  if (guild.owner) return true;
  try {
    const permissions = BigInt(guild.permissions || '0');
    return (permissions & 8n) !== 0n || (permissions & 32n) !== 0n;
  } catch {
    return false;
  }
}

export function guildIconUrl(guild, size = 64, extension = 'webp') {
  if (!guild?.icon || !/^\d{1,20}$/.test(String(guild.id)) || !/^(a_)?[a-f0-9]{32}$/i.test(guild.icon)) {
    return null;
  }
  return `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.${extension}?size=${size}`;
}

export function guildBannerUrl(guild, size = 1024) {
  if (!guild?.banner || !/^\d{1,20}$/.test(String(guild.id)) || !/^(a_)?[a-f0-9]{32}$/i.test(guild.banner)) {
    return null;
  }
  const extension = guild.banner.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/banners/${guild.id}/${guild.banner}.${extension}?size=${size}`;
}

export function emojiUrl(emoji, size = 128) {
  return `https://cdn.discordapp.com/emojis/${emoji.id}.${emoji.animated ? 'gif' : 'png'}?size=${size}`;
}
