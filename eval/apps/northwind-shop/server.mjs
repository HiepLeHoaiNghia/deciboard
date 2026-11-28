import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const PORT = 4174;
const SESSION = 'sid=dev-northwind';
const types = { '.html': 'text/html', '.css': 'text/css' };

createServer((request, response) => {
  if (!(request.headers.cookie ?? '').includes(SESSION)) {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end('<!doctype html><html><body><h1 class="login">Sign in to Northwind</h1><p>Your session has ended.</p></body></html>');
    return;
  }
  const name = (request.url ?? '/').split('?')[0].replace(/^\/+/, '') || 'index.html';
  try {
    const body = readFileSync(join(import.meta.dirname, 'public', name.replace(/\.\./g, '')));
    response.writeHead(200, { 'content-type': types[name.slice(name.lastIndexOf('.'))] ?? 'text/plain' });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Northwind shop on http://127.0.0.1:${PORT}/ (a login is needed)`));
