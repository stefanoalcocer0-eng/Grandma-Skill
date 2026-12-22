import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isLocal } from '../skills/grandma/scripts/grandma.mjs';
import { scoreRun } from '../skills/grandma/scripts/report.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, '../skills/grandma/scripts/grandma.mjs');
const FIX = pathToFileURL(path.join(here, 'fixture.html')).href;
function visitor() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grandma-'));
  const g = (...a) => new Promise((ok) => execFile(process.execPath, [CLI, ...a], { env: { ...process.env, GRANDMA_DIR: dir } }, (e, so, se) => ok({ code: e ? e.code : 0, out: so + se })));
  const run = (n = 'run-1') => JSON.parse(fs.readFileSync(path.join(dir, n, 'run.json'), 'utf8'));
  return { dir, g, run };
}
const T = ['--thinks', 'let me see now'];

describe('grandma', { concurrency: 4 }, () => {
test('only this computer counts as local', { concurrency: true }, async () => {
  for (const u of ['http://localhost:3000', 'http://127.0.0.1', 'file:///x.html', 'http://[::1]:80', 'http://app.localhost']) assert.equal(isLocal(u), true, u);
  for (const u of ['https://example.com', 'http://localhost.example.com', 'http://127.example.com']) assert.equal(isLocal(u), false, u);
});
test('grades follow the verdict', { concurrency: true }, async () => {
  const r = (verdict, patience) => scoreRun({ verdict, patience, startPatience: 100, steps: [] }).grade;
  assert.deepEqual([r('made_it', 80), r('made_it', 50), r('made_it', 10), r('thinks_so', 90), r('made_it_unknowingly', 90), r('gave_up', 90)], ['A', 'B', 'C', 'D', 'D', 'F']);
});
test('refuses other people\'s websites unless told otherwise', { concurrency: true }, async () => {
  const { g } = visitor(); const r = (await g('start', 'https://example.com', '--goal', 'x'));
  assert.equal(r.code, 1); assert.match(r.out, /--allow-remote/);
});
test('a full visit', { concurrency: true }, async () => {
  const { dir, g, run } = visitor();
  const s = (await g('start', FIX, '--goal', 'order', '--success-text', 'order placed'));
  assert.equal(s.code, 0, s.out);
  assert.doesNotMatch(s.out, /order placed/i, 'the success check must not leak to her');
  assert.equal((await g('tap', '100', '130')).code, 1, 'a thought is required');
  assert.match((await g('tap', '100', '130', ...T)).out, /changed|Nothing/); // focus ring may show
  assert.match((await g('tap', '700', '600', ...T)).out, /screen changed|Nothing/);
  assert.match((await g('tap', '700', '600', ...T)).out, /nothing/i);
  assert.match((await g('type', 'hello', ...T)).out, /no letters appear/);
  ;(await g('tap', '100', '220', ...T)); (await g('type', 'hunter2', ...T));
  assert.doesNotMatch(JSON.stringify(run()), /hunter2/, 'passwords stay out of the replay');
  assert.match((await g('tap', '400', '220', ...T)).out, /"One", "Two"/);
  assert.equal((await g('choose', 'Two', ...T)).code, 0);
  assert.match((await g('tap', '660', '130', ...T)).out, /box pops up: "Really\?"/);
  assert.equal((await g('tap', '400', '130', ...T)).code, 1);
  ;(await g('ok', ...T));
  assert.match((await g('squint', '100', '305', ...T)).out, /squint-\d+\.png/);
  const live = (await g('tap', '400', '130', ...T)).out;
  assert.doesNotMatch(live, /#live/, 'she never sees selectors');
  assert.ok(run().steps.some((s) => s.target?.selector === '#live'), 'the developer does');
  ;(await g('done', '--thinks', 'all finished'));
  assert.equal(run().verdict, 'made_it');
  fs.writeFileSync(path.join(dir, 'f.json'), JSON.stringify([{ title: '</script><b>x', step: 1, why: 'w', fix: 'f' }]));
  const rep = (await g('report', '--no-video', '--findings', path.join(dir, 'f.json')));
  assert.equal(rep.code, 0, rep.out);
  const html = fs.readFileSync(path.join(dir, 'run-1/replay.html'), 'utf8');
  assert.equal(html.match(/<\/script>/g).length, 1, 'findings cannot break out of the page');
  assert.ok(fs.statSync(path.join(dir, 'run-1/card.png')).size > 10000);
});
test('believing it is not the same as doing it', { concurrency: true }, async () => {
  const { g, run } = visitor();
  ;(await g('start', FIX, '--goal', 'order', '--success-text', 'order placed')); (await g('done', '--thinks', 'that must be it'));
  assert.equal(run().verdict, 'thinks_so');
});
test('without a check, someone has to judge', { concurrency: true }, async () => {
  const { g } = visitor();
  ;(await g('start', FIX, '--goal', 'order')); (await g('done', '--thinks', 'that must be it'));
  assert.match((await g('report', '--no-video')).out, /nobody checked/);
  assert.equal((await g('verdict', 'made_it')).code, 0);
  assert.equal((await g('report', '--no-video')).code, 0);
});
test('patience runs out', { concurrency: true }, async () => {
  const { g, run } = visitor();
  ;(await g('start', FIX, '--goal', 'order', '--patience', '12', '--phone'));
  assert.match((await g('back', ...T)).out, /visit is over|Patience/);
  ;(await g('wait', ...T));
  assert.equal(run().verdict, 'gave_up');
});
});
