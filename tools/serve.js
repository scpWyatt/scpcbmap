// Minimal static file server for local testing (ES modules need http://, not file://).
//   node tools/serve.js [port]
// The page is also served under /scpcbmap, without a redirect for the missing trailing
// slash, the way wyatt.gg/scpcbmap serves it.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.argv[2] || process.env.PORT || 8080);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.md': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};
const blocked = ['upstream', 'saves', 'node_modules', '.git'];

http
  .createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '').replace(/^scpcbmap(\/|$)/, '');
    if (rel === '') rel = 'index.html';
    const file = path.resolve(root, rel);
    const top = path.relative(root, file).split(path.sep)[0];
    if (!file.startsWith(root + path.sep) || blocked.includes(top)) {
      res.writeHead(404).end('Not found');
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404).end('Not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': types[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      res.end(data);
    });
  })
  .listen(port, () => console.log(`Serving ${root} at http://localhost:${port}/`));
