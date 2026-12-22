import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch } from '../skills/grandma/scripts/grandma.mjs';
import { outOfReach } from '../skills/grandma/scripts/family.mjs';

const CLI = fileURLToPath(new URL('../skills/grandma/scripts/grandma.mjs', import.meta.url));
const html = `<!doctype html><meta name="viewport" content="width=device-width"><title>Form</title><body style="margin:0;font:16px sans-serif">
<button id="top" style="position:absolute;left:8px;top:8px;width:120px;height:50px" onclick="this.textContent='pressed'">Top</button>
<p style="position:absolute;top:80px;margin:0 20px">${'The secret is in this long paragraph that goes on and on for quite a while. '.repeat(4)}</p>
<input id="i" style="position:absolute;left:20px;top:420px;width:300px;height:50px"><button id="low" style="position:absolute;left:20px;top:600px;width:300px;height:60px" onclick="this.textContent+='!'">Low</button>`;
function home() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'family-')), page = path.join(dir, 'p.html'); fs.writeFileSync(page, html);
  const g = (...a) => new Promise((ok) => execFile(process.execPath, [CLI, ...a], { env: { ...process.env, GRANDMA_DIR: path.join(dir, 'g') } }, (e, so, se) => ok({ code: e ? e.code : 0, out: so + se })));
  return { dir: path.join(dir, 'g'), url: pathToFileURL(page).href, g, run: (n) => JSON.parse(fs.readFileSync(path.join(dir, 'g', n, 'run.json'), 'utf8')) };
}
const T = ['--thinks', 'let me see'];
test('reach', () => {
  const v = { width: 390, height: 844 };
  assert.equal(outOfReach(200, 40, v), true); assert.equal(outOfReach(40, 300, v), true);
  assert.equal(outOfReach(300, 300, v), false); assert.equal(outOfReach(40, 700, v), false);
});
describe('the family', { concurrency: 3 }, () => {
  test('dad: a stretch costs more, and the baby makes the page forget', async () => {
    const { g, url, run } = home();
    await g('start', url, '--goal', 'x', '--as', 'dad');
    await g('--as', 'dad', 'tap', '60', '32', ...T);
    await g('--as', 'dad', 'tap', '170', '445', ...T);
    const r = await g('--as', 'dad', 'type', 'hello there', ...T);
    assert.match(r.out, /baby starts crying.*loaded afresh/);
    const [a, b, c] = run('run-1').steps;
    assert.equal(a.stretch, true); assert.equal(b.stretch, undefined); assert.equal(c.baby, 'reloaded');
    assert.equal(90 - a.patience, 7);
    await g('--as', 'dad', 'tap', '170', '445', ...T);
    assert.equal((await g('--as', 'dad', 'giveup', ...T)).out.includes('baby wins'), true);
    assert.equal(run('run-1').verdict, 'gave_up');
  });
  test('the teen sees scribbles where long text is, until they read it', async () => {
    const { g, url, dir } = home();
    await g('start', url, '--goal', 'x', '--as', 'teen');
    const b = await launch(), p = await b.newPage();
    // dark pixels inside the paragraph: letters have them, scribbles don't
    const dark = (f) => p.evaluate(async (s) => { const i = new Image(); i.src = s; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0);
      const d = c.getImageData(30, 85, 300, 100).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k] < 90) n++; return n; }, 'data:image/png;base64,' + fs.readFileSync(f).toString('base64'));
    assert.equal(await dark(path.join(dir, 'run-1/see-01.png')), 0);
    await b.close();
    assert.match((await g('--as', 'teen', 'squint', '190', '130', ...T)).out, /actually read it.*squint-01\.png/);
    await g('--as', 'teen', 'stop');
  });
  test('a slow page costs the teen patience, but not Grandma', async () => {
    const { g, run } = home();
    const server = http.createServer((q, r) => { const send = () => { r.setHeader('content-type', 'text/html'); r.end('<title>Shop</title><a href="/slow" style="position:absolute;left:0;top:0;width:390px;height:300px">Next page</a>' + q.url); }; if (q.url === '/slow') setTimeout(send, 3300); else send(); });
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    const url = `http://127.0.0.1:${server.address().port}/`;
    try {
      for (const w of ['teen', 'grandma']) { await g('start', url, '--goal', 'x', '--phone', '--as', w); }
      const [t, gr] = await Promise.all(['teen', 'grandma'].map((w) => g('--as', w, 'tap', '190', '150', ...T)));
      assert.match(t.out, /It took 3 seconds/); assert.doesNotMatch(gr.out, /It took/);
      assert.ok(run('run-1').steps[0].loadMs > 3000); assert.ok(60 - run('run-1').patience >= 3 + 8, String(run('run-1').patience));
      assert.equal(run('run-2').patience, 97);
    } finally { await Promise.all(['teen', 'grandma'].map((w) => g('--as', w, 'stop'))); server.closeAllConnections(); server.close(); }
  });
  test('they can all visit at once, and get one picture', async () => {
    const { g, url, dir } = home();
    for (const w of ['grandma', 'teen', 'dad']) assert.equal((await g('start', url, '--goal', 'x', '--phone', '--as', w)).code, 0);
    await Promise.all(['grandma', 'teen', 'dad'].map((w) => g('--as', w, 'giveup', ...T)));
    const r = await g('family', '--runs', 'run-1,run-2,run-3');
    assert.equal(r.code, 0, r.out); assert.match(r.out, /Grandma: F.*\nThe teen: F \(They left\)\nDad: F/);
    assert.ok(fs.statSync(path.join(dir, 'family-1-2-3.png')).size > 10000);
    const b = await launch(), p = await b.newPage(), errors = []; p.on('pageerror', (e) => errors.push(e.message));
    await Promise.all([2, 3].map((n) => g('report', '--run', `run-${n}`, '--no-video')));
    for (const [n, name] of [[2, 'The teen'], [3, 'Dad']]) { // everyone's replay plays from start to end
      await p.goto(pathToFileURL(path.join(dir, `run-${n}/replay.html`)).href);
      await p.evaluate(() => { for (let t = 0; t <= window.total; t += 200) window.renderAt(t); });
      assert.match(await p.title(), new RegExp(`^${name} tries`));
      assert.equal(await p.locator('#gran svg').getAttribute('aria-label'), name, 'with their own face');
    }
    await b.close(); assert.deepEqual(errors, []);
    assert.match((await g('badge', '--run', 'run-2')).out, /badge is Grandma's/);
    assert.match((await g('start', url, '--goal', 'x', '--as', 'uncle')).out, /Nobody called/);
  });
});

const pad = (touch) => `<!doctype html><meta name="viewport" content="width=device-width"><title>Pad</title><body style="margin:0;height:3000px"><canvas id="c" width="380" height="400" style="border:1px solid;${touch}"></canvas><p id="n">0</p>
<script>const c=document.getElementById('c'),x=c.getContext('2d');let on=0,n=0;c.onpointerdown=e=>{on=1;x.moveTo(e.offsetX,e.offsetY)};c.onpointermove=e=>{if(on){x.lineTo(e.offsetX,e.offsetY);x.lineWidth=4;x.stroke();n++}};c.onpointerup=c.onpointercancel=e=>{on=0;document.getElementById('n').textContent=e.type+' '+(n>10?'long':'short')}</script>`;
describe('dragging', { concurrency: 3 }, () => {
  for (const [name, touch, phone, seen] of [['a mouse draws a line', '', false, 'pointerup long'], ['a finger draws a line', 'touch-action:none', true, 'pointerup long'], ['a finger scrolls a page that forgot about touch', '', true, 'pointercancel short']]) test(name, async () => {
    const { g, dir, run } = home(), file = path.join(path.dirname(dir), 'pad.html'); fs.writeFileSync(file, pad(touch));
    assert.equal((await g('start', pathToFileURL(file).href, '--goal', 'x', '--success-text', seen, ...(phone ? ['--phone'] : []))).code, 0);
    assert.match((await g('drag', '100', '300', ...T)).out, /Say where to start/);
    const r = await g('drag', '100', '320', '110', '100', '300', '100', ...T);
    assert.equal(r.code, 0, r.out); assert.match(r.out, /screen changed/);
    assert.equal(run('run-1').steps.length, 1); assert.equal(run('run-1').goalMetAt, 1);
    await g('stop');
  });
});

for (const phone of [false, true]) test(`tickers and highlights do not hide a dead button${phone ? ' on a phone' : ''}`, async () => {
  const { g, dir, run } = home(), file = path.join(path.dirname(dir), 'tick.html');
  fs.writeFileSync(file, `<!doctype html><meta name="viewport" content="width=device-width"><title>Tick</title><style>@keyframes s{to{transform:translateX(-100%)}}#t{animation:s 9s linear infinite;white-space:nowrap;display:inline-block;padding-left:60%}button{transition:.2s}button:hover{background:#b3195b;color:#fff}#m:hover+div{display:block!important}</style><body style="margin:0"><div style="overflow:hidden;height:30px;width:100%"><div id="t">${'News and more news. '.repeat(9)}</div></div>
<button style="position:absolute;left:100px;top:200px;width:200px;height:60px">Dead</button><button style="position:absolute;left:100px;top:400px;width:200px;height:60px" onclick="this.textContent='Yes!'">Live</button><button id="m" style="position:absolute;left:20px;top:560px;width:200px;height:50px">Menu</button><div style="display:none;position:absolute;left:20px;top:640px;background:#cde;width:300px;height:60px">Opened by hovering</div><b id="c" style="position:absolute;left:20px;top:320px">0</b><script>setInterval(()=>c.textContent=Math.random(),100)</script>`);
  await g('start', pathToFileURL(file).href, '--goal', 'x', ...(phone ? ['--phone'] : []));
  for (let i = 0; i < 2; i++) assert.match((await g('tap', '200', '230', ...T)).out, /Nothing seems|Still nothing/);
  assert.match((await g('tap', '200', '430', ...T)).out, /screen changed/);
  assert.match((await g('tap', '120', '585', ...T)).out, /screen changed/);
  assert.deepEqual(run('run-1').steps.map((s) => s.changed), [false, false, true, true]); await g('stop');
});
