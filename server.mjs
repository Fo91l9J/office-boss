// Лише роздає файли гри. Нічого не збирає й не надсилає.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT ?? 4848), root = fileURLToPath(new URL('.', import.meta.url));
const MOUNTS = [['/three/', join(root, 'node_modules/three/')], ['/', join(root, 'public/')]];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

const server = http.createServer(async (req, res) => {
  let path; try { path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { return res.writeHead(400).end(); }
  const [prefix, dir] = MOUNTS.find(([p]) => path.startsWith(p)), file = normalize(join(dir, path === '/' ? 'index.html' : path.slice(prefix.length)));
  if (!file.startsWith(normalize(dir).replace(/[\\/]?$/, sep))) return res.writeHead(403).end();
  try { const data = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }).end(data); } catch { res.writeHead(404).end('Немає такого файлу'); }
});
server.on('error', (err) => { console.error(err.code === 'EADDRINUSE' ? `Порт ${PORT} зайнятий: гра, мабуть, уже запущена на http://localhost:${PORT}` : err); process.exit(1); });
server.listen(PORT, '127.0.0.1', () => console.log(`Гра: http://localhost:${PORT}`));
