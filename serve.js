// Opens the page on this computer only: npm start, then http://localhost:8000
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.csv': 'text/csv' };
const PORT = 8000;

createServer(async (request, response) => {
  try {
    const path = normalize(decodeURIComponent(new URL(request.url, 'http://localhost').pathname));
    const type = TYPES[extname(path)] ?? 'text/html';
    const file = await readFile(join(import.meta.dirname, extname(path) ? path : join(path, 'index.html')));
    response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' }).end(file);
  } catch {
    response.writeHead(404).end('Not found');
  }
}).listen(PORT, 'localhost', () => console.log(`Open http://localhost:${PORT}`));
