import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const PORT = 4173;
const types = { '.html': 'text/html', '.css': 'text/css' };

createServer((request, response) => {
  const name = (request.url ?? '/').split('?')[0].replace(/^\/+/, '') || 'index.html';
  try {
    const body = readFileSync(join(import.meta.dirname, 'public', name.replace(/\.\./g, '')));
    response.writeHead(200, { 'content-type': types[name.slice(name.lastIndexOf('.'))] ?? 'text/plain' });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Northwind site on http://127.0.0.1:${PORT}/`));
