export class ApiError extends Error {
  constructor(code, status, message) {
    super(message || code || 'Falha na requisição');
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

function notifyExpired(path, status) {
  if (status === 401 && !path.startsWith('/api/auth/') && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('zunder:auth-expired'));
  }
}

async function requestJson(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }
  if (!response.ok) {
    notifyExpired(path, response.status);
    throw new ApiError(data?.error || 'request_failed', response.status, data?.message);
  }
  return data;
}

async function requestBlob(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (!response.ok) {
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    notifyExpired(path, response.status);
    throw new ApiError(data?.error || 'download_failed', response.status, data?.message);
  }
  return {
    blob: await response.blob(),
    found: Number(response.headers.get('X-Export-Found') || 0),
    downloaded: Number(response.headers.get('X-Export-Downloaded') || 0),
    disposition: response.headers.get('content-disposition') || '',
  };
}

export const api = {
  accounts: () => requestJson('/api/accounts'),
  session: () => requestJson('/api/session'),
  login: (credential, save) => requestJson('/api/auth/login', {
    method: 'POST',
    body: { credential, save },
  }),
  restore: (accountId) => requestJson('/api/auth/restore', {
    method: 'POST',
    body: { accountId },
  }),
  logout: () => requestJson('/api/auth/logout', { method: 'POST', body: {} }),
  clearAccounts: () => requestJson('/api/accounts', { method: 'DELETE' }),
  removeAccount: (accountId) => requestJson(`/api/accounts/${encodeURIComponent(accountId)}`, {
    method: 'DELETE',
  }),
  guilds: () => requestJson('/api/guilds'),
  guild: (guildId) => requestJson(`/api/guilds/${encodeURIComponent(guildId)}`),
  branding: (guildId) => requestJson(`/api/guilds/${encodeURIComponent(guildId)}/branding`),
  emojis: (guildId) => requestJson(`/api/guilds/${encodeURIComponent(guildId)}/emojis`),
  exportEmojis: (guildId) => requestBlob(`/api/guilds/${encodeURIComponent(guildId)}/emojis/export`, {
    method: 'POST',
    body: {},
  }),
  exportBranding: (guildId) => requestBlob(`/api/guilds/${encodeURIComponent(guildId)}/branding/export`, {
    method: 'POST',
    body: {},
  }),
  exportWebsite: (url) => requestBlob('/api/website-export', {
    method: 'POST',
    body: { url },
  }),
  history: () => requestJson('/api/history'),
  template: (guildId) => requestJson(`/api/guilds/${encodeURIComponent(guildId)}/template`, {
    method: 'POST',
    body: {},
  }),
  startClone: (payload) => requestJson('/api/clone', {
    method: 'POST',
    body: payload,
  }),
  cloneStatus: (jobId) => requestJson(`/api/clone/${encodeURIComponent(jobId)}`),
};

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function filenameFromDisposition(disposition, fallback) {
  const match = /filename="?([^";]+)"?/i.exec(disposition || '');
  return match ? match[1] : fallback;
}
