// A README badge with Grandma's verdict, and the small page it opens.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { scoreRun } from './report.mjs';
import { plain } from './lessons.mjs';

const HOME = 'https://github.com/stefanoalcocer0-eng/Grandma-Skill';
const GREEN = '#17734a', AMBER = '#9a4d00', BERRY = '#b3195b';

// Only an A or a B is approval. Everything else says what happened.
export function verdictText({ grade, verdict }) {
  if (grade === 'A' || grade === 'B') return { left: 'Grandma approved', right: grade, color: GREEN };
  const right = { made_it: 'got there in the end', made_it_unknowingly: 'did it by accident', thinks_so: 'thinks it worked', gave_up: 'went to make tea' }[verdict];
  return { left: 'Grandma', right, color: grade === 'F' ? BERRY : AMBER };
}

const wide = (s) => Math.round([...s].reduce((n, c) => n + (/[ilj.,' ]/.test(c) ? 3.9 : /[mwMW]/.test(c) ? 10 : /[A-Z]/.test(c) ? 7.6 : 6.7), 0));
export function badgeSvg(score) {
  const { left, right, color } = verdictText(score);
  const a = wide(left), b = wide(right), L = a + 32, R = b + 14, W = L + R;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="20" role="img" aria-label="${left}: ${right}"><title>${left}: ${right}</title>
<clipPath id="r"><rect width="${W}" height="20" rx="4"/></clipPath>
<g clip-path="url(#r)"><rect width="${L}" height="20" fill="#2a1c33"/><rect x="${L}" width="${R}" height="20" fill="${color}"/>
<g transform="translate(4 1)"><circle cx="9" cy="3" r="2.6" fill="#e9e6ee"/><circle cx="9" cy="10.5" r="7.3" fill="#e9e6ee"/><ellipse cx="9" cy="11.6" rx="5.5" ry="5.6" fill="#f3c9a9"/>
<g fill="#fff" stroke="#2a1c33" stroke-width=".9"><circle cx="6.6" cy="11" r="2"/><circle cx="11.4" cy="11" r="2"/></g><path d="M7.2 14.8q1.8 1.3 3.6 0" fill="none" stroke="#8d3b46" stroke-width=".9" stroke-linecap="round"/></g></g>
<g fill="#fff" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11"><text x="26" y="14" textLength="${a}">${left}</text><text x="${L + 7}" y="14" textLength="${b}" font-weight="${right.length === 1 ? 'bold' : 'normal'}">${right}</text></g></svg>
`;
}

export function makeBadge({ dir, run, out, replay }) {
  const files = ['badge.svg', 'card.png', 'replay.gif', 'README.md'];
  if (fs.existsSync(out) && fs.readdirSync(out).length && !fs.existsSync(path.join(out, 'badge.svg'))) {
    throw new Error(`${out} already exists and isn't Grandma's. Pick another folder with --out.`);
  }
  if (!fs.existsSync(path.join(dir, 'card.png'))) throw new Error('Make the report first: report --findings ...');
  const score = scoreRun(run), v = verdictText(score), gif = path.join(out, 'replay.gif');
  fs.mkdirSync(out, { recursive: true });
  fs.rmSync(gif, { force: true }); // an old replay must not sit under a new grade
  let film = false;
  if (replay) {
    const src = ['replay.mp4', 'replay.webm'].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f));
    if (!src) throw new Error('This visit has no video. Run report again without --no-video.');
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-vf', 'fps=10,setpts=PTS/1.2,scale=840:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', gif]);
    if (r.status !== 0) throw new Error('Turning the replay into a GIF needs ffmpeg. Install it, or leave out --replay.');
    film = true;
  }
  fs.writeFileSync(path.join(out, 'badge.svg'), badgeSvg(score));
  fs.copyFileSync(path.join(dir, 'card.png'), path.join(out, 'card.png'));
  const day = run.startedAt.slice(0, 10);
  fs.writeFileSync(path.join(out, 'README.md'), `# Grandma tried ${plain(run.title, 60)}

![${v.left}: ${v.right}](card.png)

| | |
|---|---|
| Her errand | ${plain(run.goal, 160)} |
| How it went | ${score.label} (grade ${score.grade}) |
| Steps | ${score.steps} |
| Patience left | ${score.patience}% |
| Screen | ${run.device} |
| Date | ${day} |
${film ? '\n## Watch her\n\n![The replay of her visit](replay.gif)\n' : ''}
## What she said

${run.steps.map((s) => `${s.n}. ${plain(s.thinks, 220)}`).join('\n')}

---

Grandma is one simulated visitor, played by Claude with blurry eyes, shaky hands and limited patience. This is how it went on ${day}, and it doesn't replace testing with real people.

**[Send Grandma to your own app](${HOME})**
`);
  return { files: files.filter((f) => fs.existsSync(path.join(out, f))), says: `${v.left}: ${v.right}` };
}
