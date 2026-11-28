import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
process.env.DECIBOARD_HEADLESS = '1';
export const results = [];

export function check(ok, what) {
  results.push({ ok, what });
  const mark = ok ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m';
  console.log(`  ${mark}  ${what}`);
}

export async function until(read, what, ms = 6000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const val = await read();
    if (val) return val;
    await sleep(50);
  }
  check(false, `Timed out waiting for: ${what}`);
  return null;
}

export async function startTestTarget() {
  const here = dirname(fileURLToPath(import.meta.url));
  const htmlPath = join(here, 'fixtures/sample-app.html');
  const html = readFileSync(htmlPath, 'utf8');
  const server = createServer((_req, res) => {
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'x-frame-options': 'DENY'
    });
    res.end(html);
  });

  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const port = server.address().port;
  return { server, url: `http://127.0.0.1:${port}` };
}

export async function startDeciboard(cliPath, roundPath, targetUrl) {
  const args = ['open', roundPath, '--port', '0'];
  if (targetUrl) {
    args.push('--target', targetUrl);
  }
  const child = spawn(process.execPath, [cliPath, ...args], {
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let output = '';
  child.stdout.on('data', (d) => (output += d));
  child.stderr.on('data', (d) => (output += d));

  const boardUrl = await until(async () => {
    const match = output.match(/Board:\s+(http:\/\/127\.0\.0\.1:\d+\/__rb\/)/);
    return match ? match[1] : null;
  }, 'Deciboard CLI board address', 8000);

  return { child, boardUrl };
}
