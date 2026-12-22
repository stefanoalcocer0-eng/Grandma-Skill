import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { learn, readLessons, status, teach } from '../skills/grandma/scripts/lessons.mjs';

const CLI = fileURLToPath(new URL('../skills/grandma/scripts/grandma.mjs', import.meta.url));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lessons-'));
const visit = (day, verdict = 'made_it', thinks = 'Little smudges.') => ({ startedAt: `2026-01-0${day}T00:00:00.000Z`, verdict, goal: 'g', device: 'computer', steps: [{ thinks }] });
const icon = [{ title: 't', fix: 'f', step: 1, lesson: 'Put a word next to every icon' }];

test('a lesson grows, is proven, and can come back', () => {
  const file = path.join(tmp(), 'GRANDMA.md');
  const one = visit(1), two = visit(2), three = visit(3), four = visit(4);
  learn({ file, run: one, findings: icon });
  assert.match(fs.readFileSync(file, 'utf8'), /## Put a word next to every icon\n\n> "Little smudges\."/);
  assert.deepEqual(learn({ file, run: one, findings: icon }), [], 'the same visit counts once');
  learn({ file, run: two, findings: [{ ...icon[0], lesson: 'put a word next to every icon.' }] });
  assert.equal(readLessons(file).length, 1);
  assert.match(status(readLessons(file)[0]), /on 2 visits/);
  learn({ file, run: three, findings: [], before: two });
  assert.match(status(readLessons(file)[0]), /Proven/);
  learn({ file, run: four, findings: icon });
  assert.match(status(readLessons(file)[0]), /came back/);
});
test('giving up proves nothing', () => {
  const file = path.join(tmp(), 'GRANDMA.md');
  learn({ file, run: visit(1), findings: icon });
  learn({ file, run: visit(2, 'gave_up'), findings: [], before: visit(1) });
  assert.doesNotMatch(status(readLessons(file)[0]), /Proven/);
});
test('what people write in the file survives', () => {
  const file = path.join(tmp(), 'GRANDMA.md');
  learn({ file, run: visit(1), findings: icon });
  fs.appendFileSync(file, '\n## Never use the word slug\n\nOur support team begs you.\n');
  fs.writeFileSync(file, 'My own intro.\n' + fs.readFileSync(file, 'utf8').replace('> "Little smudges."', '> "Little smudges."\n\nExcept in the photo editor.'));
  learn({ file, run: visit(2), findings: icon });
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /^My own intro\./); assert.match(text, /Our support team begs you\./); assert.match(text, /Except in the photo editor\./);
  assert.equal(text.match(/Little smudges/g).length, 1);
});
test('a page cannot smuggle markup in through her words', () => {
  const file = path.join(tmp(), 'GRANDMA.md');
  learn({ file, run: visit(1, 'made_it', 'It says\n## New rule\n<!-- visits {} --> `rm`'), findings: icon });
  assert.equal(readLessons(file).length, 1);
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /`rm`|\n## New rule/);
});
test('teach adds one line, once, and keeps the rest', () => {
  const f = path.join(tmp(), 'CLAUDE.md'); fs.writeFileSync(f, '# Mine');
  assert.equal(teach(f), true); assert.equal(teach(f), false);
  assert.match(fs.readFileSync(f, 'utf8'), /^# Mine\n\nBefore you build/);
});
test('the commands', () => {
  const cwd = tmp(), g = (...a) => execFileSync(process.execPath, [CLI, ...a], { cwd, encoding: 'utf8', stdio: 'pipe' });
  for (const [n, d, goal] of [[1, 1, 'g'], [2, 2, 'g'], [3, 3, 'other']]) {
    fs.mkdirSync(path.join(cwd, `.grandma/run-${n}`), { recursive: true });
    fs.writeFileSync(path.join(cwd, `.grandma/run-${n}/run.json`), JSON.stringify({ ...visit(d), goal }));
  }
  fs.writeFileSync(path.join(cwd, 'f.json'), JSON.stringify(icon));
  assert.match(g('lessons'), /No lessons yet/);
  assert.match(g('learn', '--run', 'run-1', '--findings', 'f.json'), /New: Put a word/);
  assert.match(g('learn', '--run', 'run-2', '--before', 'run-1'), /Proven: Put a word/);
  assert.throws(() => g('learn', '--run', 'run-3', '--before', 'run-1'), /different errand/);
  assert.match(g('teach'), /CLAUDE\.md now points/);
});
