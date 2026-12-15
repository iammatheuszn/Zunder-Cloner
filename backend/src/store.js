import { del as deleteBlob, get, put } from '@vercel/blob';

const enabled = Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);

function blobPath(key) {
  return `kv/${Buffer.from(String(key), 'utf8').toString('base64url')}.json`;
}

async function read(key) {
  const result = await get(blobPath(key), { access: 'private', useCache: false });
  if (!result) return null;
  const text = await new Response(result.stream).text();
  try {
    const envelope = JSON.parse(text);
    if (envelope.expiresAt && envelope.expiresAt <= Date.now()) {
      await deleteBlob(blobPath(key)).catch(() => {});
      return null;
    }
    return envelope.value;
  } catch {
    return null;
  }
}

async function write(key, value, options = {}) {
  const envelope = {
    value,
    expiresAt: options.ex ? Date.now() + options.ex * 1000 : null,
  };
  await put(blobPath(key), JSON.stringify(envelope), {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

async function remove(key) {
  await deleteBlob(blobPath(key)).catch(() => {});
}

export const blobStore = enabled
  ? { get: read, set: write, del: remove }
  : null;
