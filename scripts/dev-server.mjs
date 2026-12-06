import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = process.env.PORT || 8000;
// Supabase project for this run: 'npm run dev' -> dev (test project), 'npm run dev:prod' -> prod.
const env = process.argv.includes('--prod') ? 'prod' : 'dev';
// Never served (repo internals, deps, local agent notes).
const HIDDEN = new Set(['.git', 'node_modules', '.superpowers']);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

http.createServer(async (req, res) => {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    let rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    if (rel === '/js/env.js') {
      res.writeHead(200, { ...headers, 'Content-Type': MIME['.js'] });
      res.end(`window.LG_ENV = '${env}';
`);
      return;
    }
    const file = path.resolve(root, '.' + rel);
    if (file !== root && !file.startsWith(root + path.sep)) throw new Error('forbidden');
    const top = path.relative(root, file).split(path.sep)[0].toLowerCase();
    if (HIDDEN.has(top)) throw new Error('forbidden');
    const body = await readFile(file);
    res.writeHead(200, { ...headers, 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}  (Supabase: ${env === 'prod' ? 'PROD' : 'dev/test'})`));
