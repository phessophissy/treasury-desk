/**
 * Zero-dependency static server for local dev & simple deployments.
 * The API key NEVER leaves the server scripts — the browser only reads
 * pre-generated JSON from public/data, so nothing sensitive ships to users.
 *
 * Run: npm start  →  http://localhost:3000
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
const publicDir = path.join(root, 'public');
const PORT = process.env.PORT || 3000;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

async function resolveFile(urlPath) {
  const clean = decodeURIComponent(urlPath.split('?')[0]);
  let p = path.join(publicDir, clean);
  if (!p.startsWith(publicDir)) return null;
  if (clean.endsWith('/')) p = path.join(p, 'index.html');
  try {
    const s = await stat(p);
    if (s.isDirectory()) p = path.join(p, 'index.html');
    return p;
  } catch {
    return null;
  }
}

createServer(async (req, res) => {
  try {
    let p = await resolveFile(req.url || '/');
    if (!p && !(req.url || '').includes('.')) p = path.join(publicDir, 'index.html');
    if (!p) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
      return;
    }
    const body = await readFile(p);
    res.writeHead(200, {
      'content-type': TYPES[path.extname(p)] || 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    res.end(body);
  } catch (e) {
    res.writeHead(500, { 'content-type': 'text/plain' });
    res.end('server error: ' + e.message);
  }
}).listen(PORT, () => {
  console.log(`Treasury Desk running → http://localhost:${PORT}`);
  console.log('Tip: run `npm run update` to refresh data from CoinGecko.');
});