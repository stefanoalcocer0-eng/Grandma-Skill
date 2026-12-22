import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { badgeSvg, makeBadge, verdictText } from '../skills/grandma/scripts/badge.mjs';

const visit = (over = {}) => ({ title: 'Shop', goal: 'Buy a hat', device: 'phone', startedAt: '2026-01-02T00:00:00Z', verdict: 'made_it', patience: 90, startPatience: 100, steps: [{ n: 1, thinks: 'A hat.' }], ...over });
const place = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'badge-')); fs.writeFileSync(path.join(d, 'card.png'), 'x'); return d; };

test('only A and B are approval', () => {
  assert.equal(verdictText({ grade: 'A', verdict: 'made_it' }).left, 'Grandma approved');
  for (const [grade, verdict] of [['C', 'made_it'], ['D', 'thinks_so'], ['D', 'made_it_unknowingly'], ['F', 'gave_up']]) {
    const v = verdictText({ grade, verdict }); assert.doesNotMatch(v.left + v.right, /approved/); assert.ok(v.right);
    assert.match(badgeSvg({ grade, verdict }), new RegExp(v.right));
  }
});
test('the page is made, and app text cannot break it', () => {
  const dir = place(), out = path.join(dir, 'grandma');
  const r = makeBadge({ dir, out, run: visit({ title: '<img src=x>](http://evil) | Shop', goal: 'a | b\n# c' }) });
  assert.deepEqual(r.files, ['badge.svg', 'card.png', 'README.md']);
  const md = fs.readFileSync(path.join(out, 'README.md'), 'utf8');
  assert.doesNotMatch(md, /<img|\]\(http:\/\/evil|\n# c/); assert.match(md, /2026-01-02/);
});
test('a new grade replaces the old one, replay included', () => {
  const dir = place(), out = path.join(dir, 'grandma');
  makeBadge({ dir, out, run: visit() }); fs.writeFileSync(path.join(out, 'replay.gif'), 'old');
  makeBadge({ dir, out, run: visit({ verdict: 'gave_up' }) });
  assert.match(fs.readFileSync(path.join(out, 'badge.svg'), 'utf8'), /went to make tea/);
  assert.equal(fs.existsSync(path.join(out, 'replay.gif')), false);
});
test("someone else's folder is left alone", () => {
  const dir = place(), out = path.join(dir, 'grandma'); fs.mkdirSync(out); fs.writeFileSync(path.join(out, 'mine.txt'), 'x');
  assert.throws(() => makeBadge({ dir, out, run: visit() }), /isn't Grandma's/); assert.deepEqual(fs.readdirSync(out), ['mine.txt']);
});
