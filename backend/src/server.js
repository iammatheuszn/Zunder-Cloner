import app from './app.js';

const PORT = Number(process.env.PORT || 5601);
const HOST = process.env.HOST || '127.0.0.1';
const DEMO = process.env.DEMO === '1';

app.listen(PORT, HOST, () => {
  const mode = DEMO ? ' (demo habilitado)' : '';
  const shownHost = HOST === '0.0.0.0' || HOST === '::' ? '127.0.0.1' : HOST;
  process.stdout.write(`Zunder Apps backend em http://${shownHost}:${PORT}${mode}\n`);
});
