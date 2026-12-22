import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../skills/grandma/scripts/grandma.mjs', import.meta.url));
const pages = { '/refused': [403, ''], '/empty-error': [500, ''], '/broken': [500, '<h1>Oops</h1>'], '/blank': [200, '<div id="root"></div>'],
  '/slow': [200, '<div id="root"></div><script>setTimeout(() => { root.textContent = "Hello" }, 5000)</script>'] };
let server;
before(() => new Promise((r) => { server = http.createServer((q, s) => { const [code, body] = pages[q.url] ?? [404, '']; s.writeHead(code, { 'content-type': 'text/html' }).end(body); }).listen(0, '127.0.0.1', r); }));
after(() => server.close());
const start = (page) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arrival-'));
  const g = (...a) => new Promise((ok) => execFile(process.execPath, [CLI, ...a], { env: { ...process.env, GRANDMA_DIR: dir } }, (e, so, se) => ok({ code: e ? e.code : 0, out: so + se })));
  return g('start', `http://127.0.0.1:${server.address().port}${page}`, '--goal', 'x').then((r) => ({ ...r, g, runs: fs.readdirSync(dir).filter((f) => f.startsWith('run-')) })); };

describe('a visit only starts on a page that arrived', { concurrency: 4 }, () => {
  for (const [page, says] of [['/refused', /refused Grandma's browser \(HTTP 403\)/], ['/broken', /HTTP 500/], ['/empty-error', /HTTP 500/], ['/blank', /completely blank/]]) {
    test(page, async () => { const r = await start(page); assert.equal(r.code, 1); assert.match(r.out, says); assert.deepEqual(r.runs, [], 'no visit is left behind'); });
  }
  test('an app that is not running', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arrival-'));
    const out = await new Promise((ok) => execFile(process.execPath, [CLI, 'start', 'http://127.0.0.1:59999', '--goal', 'x'], { env: { ...process.env, GRANDMA_DIR: dir } }, (e, so, se) => ok(so + se)));
    assert.match(out, /Nothing is running/);
  });
  test('/slow is given time', async () => { const r = await start('/slow'); assert.equal(r.code, 0, r.out); await r.g('stop'); });
});
