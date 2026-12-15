import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { Agent, fetch as undiciFetch } from 'undici';
import { createZip, safeName } from './zip.js';

const MAX_HTML = 5 * 1024 * 1024;
const MAX_ASSET = 5 * 1024 * 1024;
const MAX_TOTAL = 20 * 1024 * 1024;
const MAX_ASSETS = 40;
const MAX_REDIRECTS = 5;

function privateIpv4(address) {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0) return true;
  if (a === 192 && b === 0 && parts[2] === 2) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && parts[2] === 100) return true;
  if (a === 203 && b === 0 && parts[2] === 113) return true;
  if (a >= 224) return true;
  return false;
}

function privateIpv6(address) {
  const value = address.toLowerCase();
  if (value === '::' || value === '::1') return true;
  if (value.startsWith('fc') || value.startsWith('fd')) return true;
  if (value.startsWith('fe8') || value.startsWith('fe9') || value.startsWith('fea') || value.startsWith('feb')) return true;
  if (value.startsWith('::ffff:') || value.startsWith('64:ff9b:') || value.startsWith('2001:0:') || value.startsWith('2002:')) return true;
  if (value.startsWith('2001:db8:') || value.startsWith('100::')) return true;
  return false;
}

function isPrivateAddress(address, family) {
  return family === 4 ? privateIpv4(address) : privateIpv6(address);
}

function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true, verbatim: true })
    .then((records) => {
      const publicRecords = records.filter((record) => !isPrivateAddress(record.address, record.family));
      if (!publicRecords.length) {
        callback(new Error('Este endereço não é público.'));
        return;
      }
      if (options?.all) {
        callback(null, publicRecords);
        return;
      }
      callback(null, publicRecords[0].address, publicRecords[0].family);
    })
    .catch((error) => callback(error));
}

const publicDispatcher = new Agent({
  connections: 4,
  keepAliveTimeout: 1000,
  connect: { lookup: safeLookup, timeout: 10000 },
});

async function assertPublicUrl(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error('Informe um endereço HTTPS válido, sem usuário ou senha.');
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Informe um endereço HTTPS válido, sem usuário ou senha.');
  }
  if (url.port && url.port !== '443') {
    throw new Error('Apenas a porta 443 é permitida.');
  }
  const host = url.hostname.toLowerCase();
  if (
    host === 'localhost'
    || host.endsWith('.localhost')
    || host.endsWith('.local')
    || host.endsWith('.internal')
    || host.endsWith('.home.arpa')
  ) {
    throw new Error('Este endereço não é público.');
  }
  if (net.isIP(host)) {
    if (net.isIPv4(host) ? privateIpv4(host) : privateIpv6(host)) {
      throw new Error('Este endereço não é público.');
    }
    return url;
  }
  let records;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error('Não foi possível resolver o endereço.');
  }
  if (!records.length) throw new Error('Não foi possível resolver o endereço.');
  for (const record of records) {
    if (record.family === 4 ? privateIpv4(record.address) : privateIpv6(record.address)) {
      throw new Error('Este endereço não é público.');
    }
  }
  return url;
}

async function fetchPublic(input, { maxBytes, accept } = {}) {
  let current = await assertPublicUrl(input);
  for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
    const response = await undiciFetch(current.href, {
      dispatcher: publicDispatcher,
      redirect: 'manual',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ZunderApps/1.0)',
        Accept: accept || '*/*',
      },
      signal: AbortSignal.timeout(25000),
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) throw new Error('Redirecionamento inválido.');
      if (redirect === MAX_REDIRECTS) throw new Error('Muitos redirecionamentos.');
      current = await assertPublicUrl(new URL(location, current).href);
      continue;
    }
    if (!response.ok) {
      throw new Error(`O servidor respondeu HTTP ${response.status}.`);
    }
    if (!response.body) throw new Error('Arquivo indisponível.');
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > (maxBytes || MAX_ASSET)) {
        await reader.cancel();
        throw new Error('O arquivo excede o limite de tamanho.');
      }
      chunks.push(Buffer.from(value));
    }
    return {
      buffer: Buffer.concat(chunks),
      contentType: response.headers.get('content-type') || '',
      url: response.url || current.href,
    };
  }
  throw new Error('Muitos redirecionamentos.');
}

function extensionFor(url, contentType) {
  const fromPath = new URL(url).pathname.match(/\.[a-z0-9]{1,8}$/i);
  if (fromPath) return fromPath[0].toLowerCase();
  const type = contentType.split(';')[0].trim().toLowerCase();
  const map = {
    'text/css': '.css',
    'text/javascript': '.js',
    'application/javascript': '.js',
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/gif': '.gif',
    'image/webp': '.webp',
    'image/svg+xml': '.svg',
    'font/woff2': '.woff2',
    'font/woff': '.woff',
    'font/ttf': '.ttf',
    'video/mp4': '.mp4',
  };
  return map[type] || '.bin';
}

function resolveUrl(value, base) {
  if (!value || value.startsWith('#') || /^(data|blob|javascript|mailto|tel):/i.test(value)) return null;
  try {
    const url = new URL(value, base);
    url.hash = '';
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

function extractAttributes(tag) {
  const attributes = new Map();
  const regex = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match;
  while ((match = regex.exec(tag))) {
    attributes.set(match[1].toLowerCase(), match[3] ?? match[4] ?? match[5] ?? '');
  }
  return attributes;
}

function parseSrcset(value, base) {
  return String(value || '')
    .split(',')
    .map((candidate) => {
      const parts = candidate.trim().split(/\s+/);
      const address = resolveUrl(parts.shift(), base);
      return address ? { address, descriptor: parts.join(' ') } : null;
    })
    .filter(Boolean);
}

export async function exportWebsite(inputUrl) {
  const page = await assertPublicUrl(inputUrl);
  const fetched = await fetchPublic(page.href, {
    maxBytes: MAX_HTML,
    accept: 'text/html,application/xhtml+xml',
  });
  if (!/^text\/html(?:;|$)|^application\/xhtml\+xml(?:;|$)/i.test(fetched.contentType)) {
    throw new Error('O endereço não retornou HTML.');
  }

  let html = fetched.buffer.toString('utf8');
  let base = fetched.url || page.href;
  const baseMatch = html.match(/<base\b[^>]*href\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'=<>`]+))[^>]*>/i);
  if (baseMatch) {
    const baseValue = baseMatch[2] ?? baseMatch[3] ?? baseMatch[4] ?? '';
    const resolved = resolveUrl(baseValue, base);
    if (resolved) base = resolved;
  }

  const assets = new Map();
  const assetOrder = [];
  const addAsset = (address, extensionHint = '') => {
    if (!address || assets.has(address)) return assets.get(address) || null;
    if (assets.size >= MAX_ASSETS) return null;
    const extension = extensionHint || extensionFor(address, '');
    const name = `assets/${assets.size + 1}${extension}`;
    assets.set(address, { name, url: address, downloaded: false, bytes: null, contentType: '' });
    assetOrder.push(address);
    return name;
  };

  const tagRegex = /<(link|script|img|source|video)\b[^>]*>/gi;
  let tagMatch;
  while ((tagMatch = tagRegex.exec(html))) {
    const tag = tagMatch[0];
    const name = tagMatch[1].toLowerCase();
    const attributes = extractAttributes(tag);
    const rel = (attributes.get('rel') || '').toLowerCase();
    if (name === 'link' && !rel.split(/\s+/).includes('stylesheet') && !rel.split(/\s+/).includes('icon')) {
      continue;
    }
    for (const attribute of ['href', 'src', 'poster']) {
      if (!attributes.has(attribute)) continue;
      const resolved = resolveUrl(attributes.get(attribute), base);
      if (resolved) {
        addAsset(
          resolved,
          name === 'script' ? '.js' : name === 'link' && rel.includes('stylesheet') ? '.css' : '',
        );
      }
    }
    if (attributes.has('srcset')) {
      for (const candidate of parseSrcset(attributes.get('srcset'), base)) {
        addAsset(candidate.address);
      }
    }
  }

  const processedCss = new Set();
  const downloadQueue = [...assetOrder];
  const downloadedHtmlReplacements = new Map();
  let totalBytes = 0;

  const addCssAssets = (cssText, cssUrl) => {
    const cssBase = cssUrl;
    const regex = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)'"]+))\s*\)/gi;
    let match;
    while ((match = regex.exec(cssText))) {
      const value = match[1] ?? match[2] ?? match[3] ?? '';
      const resolved = resolveUrl(value, cssBase);
      if (!resolved) continue;
      const existing = assets.get(resolved);
      if (existing) continue;
      const name = addAsset(resolved);
      if (name) downloadQueue.push(resolved);
    }
  };

  for (let index = 0; index < downloadQueue.length; index += 1) {
    const address = downloadQueue[index];
    const asset = assets.get(address);
    if (!asset || asset.downloaded) continue;
    const remaining = MAX_TOTAL - totalBytes;
    if (remaining <= 0) break;
    try {
      const response = await fetchPublic(address, { maxBytes: Math.min(MAX_ASSET, remaining) });
      let bytes = response.buffer;
      asset.downloaded = true;
      asset.contentType = response.contentType;
      if (
        /^text\/css(?:;|$)/i.test(response.contentType)
        || asset.name.endsWith('.css')
      ) {
        if (!processedCss.has(address)) {
          processedCss.add(address);
          addCssAssets(bytes.toString('utf8'), response.url || address);
        }
        let cssText = bytes.toString('utf8');
        cssText = cssText.replace(
          /url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)'"]+))\s*\)/gi,
          (full, doubleQuoted, singleQuoted, bare) => {
            const value = doubleQuoted ?? singleQuoted ?? bare ?? '';
            const resolved = resolveUrl(value, response.url || address);
            const target = resolved ? assets.get(resolved) : null;
            if (!target || !target.name) return full;
            const relative = path.posix.relative(path.posix.dirname(target.name), target.name);
            return `url("${relative}")`;
          },
        );
        bytes = Buffer.from(cssText, 'utf8');
      }
      asset.bytes = bytes;
      totalBytes += bytes.length;
      const extension = asset.name.slice(asset.name.lastIndexOf('.'));
      downloadedHtmlReplacements.set(address, asset.name);
      downloadedHtmlReplacements.set(new URL(address).href, asset.name);
      if (extension === '.bin') {
        const guessed = extensionFor(address, response.contentType);
        if (guessed !== '.bin') {
          const nextName = asset.name.replace(/\.bin$/, guessed);
          asset.name = nextName;
          downloadedHtmlReplacements.set(address, nextName);
          downloadedHtmlReplacements.set(new URL(address).href, nextName);
        }
      }
    } catch {
      asset.downloaded = false;
    }
  }

  let output = html;
  for (const [address, replacement] of downloadedHtmlReplacements) {
    const escaped = address.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    output = output.replace(new RegExp(escaped, 'g'), replacement);
  }
  output = output.replace(/<base\b[^>]*>/gi, '');

  const downloadedCount = [...assets.values()].filter((asset) => asset.downloaded).length;
  const manifest = {
    page: fetched.url || page.href,
    assets: Object.fromEntries(
      [...assets.entries()].map(([address, asset]) => [address, asset.downloaded ? asset.name : null]),
    ),
  };

  const entries = [
    { name: 'index.html', bytes: Buffer.from(output, 'utf8') },
    {
      name: 'preview.html',
      bytes: Buffer.from(
        `<!doctype html><html><head><meta charset="utf-8"></head><body>${output}</body></html>`,
        'utf8',
      ),
    },
  ];
  for (const asset of assets.values()) {
    if (asset.downloaded && asset.bytes) entries.push({ name: asset.name, bytes: asset.bytes });
  }
  entries.push({
    name: 'manifest.json',
    bytes: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'),
  });

  return {
    archive: createZip(entries),
    downloaded: downloadedCount,
    found: assets.size,
    hostname: safeName(page.hostname, 'site'),
  };
}
