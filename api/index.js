import app from '../backend/src/app.js';

export default function handler(req, res) {
  try {
    const url = new URL(req.url, 'https://zunder.local');
    const path = url.searchParams.get('zd_path');
    if (path !== null) {
      url.searchParams.delete('zd_path');
      const query = url.searchParams.toString();
      const cleanPath = path.replace(/^\/+/, '');
      req.url = `/api/${cleanPath}${query ? `?${query}` : ''}`;
    }
  } catch {}
  return app(req, res);
}
