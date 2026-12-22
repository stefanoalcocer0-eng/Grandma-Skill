// Turns a visit into: replay.html (self-contained), card.png, and a replay video.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { whoIs } from './family.mjs';


export function scoreRun(run) {
  const patience = Math.round((run.patience / run.startPatience) * 100);
  const grade = run.verdict === 'made_it' ? (patience >= 70 ? 'A' : patience >= 45 ? 'B' : 'C') : run.verdict === 'gave_up' ? 'F' : 'D';
  return { name: run.name, verdict: run.verdict, label: whoIs(run.who).labels[run.verdict], grade, patience, steps: run.steps.length,
    dead: run.steps.filter((s) => s.changed === false).length, squints: run.steps.filter((s) => s.cmd === 'squint').length };
}

export async function renderReport({ dir, run, findings, before, quote, launch, video }) {
  const used = [...new Set(run.steps.flatMap((s) => [s.before, s.after]).concat(1))];
  const frames = Object.fromEntries(used.map((n) => [n, 'data:image/jpeg;base64,' + fs.readFileSync(path.join(dir, `frame-${String(n).padStart(2, '0')}.jpg`)).toString('base64')]));
  const { check, url: _url, ...publicRun } = run; // the report gets shared: leave out addresses and the answer
  const data = JSON.stringify({ run: publicRun, name: whoIs(run.who).name, score: scoreRun(run), findings, before, quote, frames }).replace(/</g, '\\u003c');
  const html = fs.readFileSync(new URL('./replay-template.html', import.meta.url), 'utf8').replace('/*__FACES__*/', () => fs.readFileSync(new URL('./faces.js', import.meta.url), 'utf8')).replace('"__DATA__"', () => data);
  const file = path.join(dir, 'replay.html');
  fs.writeFileSync(file, html);
  const out = [`Report: ${file}`];
  const url = new URL(`file://${path.resolve(file)}`).href;
  const browser = await launch();
  try {
    const card = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
    await card.goto(url + '?card'); await card.evaluate(() => window.ready);
    await card.screenshot({ path: path.join(dir, 'card.png') });
    out.push(`Card: ${path.join(dir, 'card.png')}`);
    if (video) out.push(`Video: ${await film(browser, url, dir)}`);
  } finally { await browser.close(); }
  return out;
}

async function film(browser, url, dir) {
  const size = { width: 1280, height: 720 };
  if (spawnSync('ffmpeg', ['-version']).status === 0) { // frame by frame: crisp, and faster than real time
    const page = await browser.newPage({ viewport: size });
    await page.goto(url + '?video'); await page.evaluate(() => window.ready);
    const total = await page.evaluate(() => window.total), fps = 15, out = path.join(dir, 'replay.mp4');
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(fps), '-i', '-', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'ignore', 'inherit'] });
    const closed = new Promise((ok, no) => { ff.on('close', (n) => (n ? no(new Error('ffmpeg could not write the video')) : ok())); ff.stdin.on('error', () => {}); });
    let last, lastKey;
    for (let t = 0; t < total; t += 1000 / fps) {
      const key = await page.evaluate((t) => window.renderAt(t), t); // skip frames where nothing moved
      if (key !== lastKey) { last = await page.screenshot({ type: 'jpeg', quality: 92 }); lastKey = key; }
      if (!ff.stdin.write(last)) await Promise.race([new Promise((r) => ff.stdin.once('drain', r)), closed]);
    }
    ff.stdin.end(); await closed;
    return out;
  }
  const ctx = await browser.newContext({ viewport: size, recordVideo: { dir, size } });
  const page = await ctx.newPage();
  await page.goto(url + '?video&play'); await page.waitForFunction(() => window.finished, null, { timeout: 0 });
  const v = page.video(); await ctx.close();
  const out = path.join(dir, 'replay.webm'); fs.renameSync(await v.path(), out);
  return out;
}
