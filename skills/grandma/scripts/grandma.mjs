#!/usr/bin/env node
// grandma.mjs - a browser with Grandma's limits built in.
// She gets blurry pictures, shaky hands and finite patience. She never gets the DOM.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { scoreRun, renderReport } from './report.mjs';
import { learn, readLessons, status, teach } from './lessons.mjs';
import { makeBadge } from './badge.mjs';

const SELF = fileURLToPath(import.meta.url);
const CACHE = path.join(os.homedir(), '.cache', 'grandma');
const ROOT = path.resolve(process.env.GRANDMA_DIR || '.grandma');
const CURRENT = path.join(ROOT, 'current.json');

export const COST = { tap: 3, type: 2, enter: 2, scroll: 2, squint: 4, back: 5, wait: 3, choose: 2, ok: 1, cancel: 1 };
export const NOTHING_HAPPENED = 7; // extra, on top of the action
const MAX_STEPS = 45;
const VERDICTS = ['made_it', 'made_it_unknowingly', 'thinks_so', 'gave_up'];

const HELP = `grandma - a browser with Grandma's limits built in

For whoever runs the test:
  setup                          install the browser into ~/.cache/grandma (only if missing)
  start <url> --goal "..."       open the page. Options:
      --phone                    phone-sized screen with touch
      --success-text "..."       text that is on the page only when the goal is really met
      --success-url "..."        or: a piece of the URL that proves it
      --patience 100             how much patience she starts with
      --storage-state file.json  start logged in (Playwright storage state)
      --watch                    show the real browser window
      --allow-remote             needed for anything that isn't on this computer
  verdict <made_it|made_it_unknowingly|thinks_so|gave_up>   when there was no success check
  report [--findings f.json] [--before run-1] [--no-video]
      --quote 3                  the step whose thought goes on the card (pick her best line)
  lessons                        what earlier visits taught (GRANDMA.md in this folder)
  learn --findings f.json [--before run-1]     add this visit's lessons to GRANDMA.md
  teach [CLAUDE.md]              tell Claude to read GRANDMA.md (adds one line)
  badge [--replay] [--out grandma]   a README badge and the page it opens.
      --replay                   put the video on that page (it shows her screens)
  stop                           close the browser without finishing

For Grandma (every one needs --thinks "what she is thinking"):
  look                           see the screen again
  tap <x> <y>                    choose "<option>"        ok | cancel  (pop-up boxes)
  type "<text>"                  enter                    back
  scroll <down|up>               squint <x> <y>           wait
  done                           giveup
`;

function parse(argv) {
  const pos = [], opt = {}, flags = new Set(['phone', 'watch', 'allow-remote', 'no-video', 'replay']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const k = a.slice(2);
    if (flags.has(k)) opt[k] = true;
    else {
      if (argv[i + 1] === undefined) die(`--${k} needs a value`);
      opt[k] = argv[++i];
    }
  }
  return { pos, opt };
}
function die(msg) { console.error(msg); process.exit(1); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function loadPlaywright() {
  for (const base of [path.join(process.cwd(), 'x.js'), SELF, path.join(CACHE, 'x.js')]) {
    const req = createRequire(base);
    for (const name of ['playwright', '@playwright/test', 'playwright-core']) {
      try { const m = req(name); if (m.chromium) return m; } catch { /* try the next one */ }
    }
  }
  return null;
}
export async function launch(headed = false) {
  const pw = loadPlaywright();
  if (!pw) throw new Error(`No browser yet. Run: node "${SELF}" setup`);
  let first;
  for (const extra of [{}, { channel: 'chrome' }, { channel: 'msedge' }]) {
    try { return await pw.chromium.launch({ headless: !headed, ...extra }); } catch (e) { first ??= e; }
  }
  throw new Error(`Could not open a browser. Run: node "${SELF}" setup\n${first.message.split('\n')[0]}`);
}
export function isLocal(url) {
  const u = new URL(url);
  if (u.protocol === 'file:') return true;
  const h = u.hostname.replace(/^\[|\]$/g, '');
  return h === 'localhost' || h.endsWith('.localhost') || h === '::1' || /^127\.\d+\.\d+\.\d+$/.test(h);
}
function rng(seed) { // mulberry32: the same seed shakes the same way
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const runDir = (name) => path.join(ROOT, path.basename(name));
const readRun = (name) => JSON.parse(fs.readFileSync(path.join(runDir(name), 'run.json'), 'utf8'));
function latestRun() {
  const all = fs.existsSync(ROOT) ? fs.readdirSync(ROOT).filter((d) => /^run-\d+$/.test(d)) : [];
  return all.sort((a, b) => a.slice(4) - b.slice(4)).pop();
}

// ---------------------------------------------------------------- the browser

async function serve(cfg) {
  const dir = runDir(cfg.name);
  const view = cfg.phone ? { width: 390, height: 844 } : { width: 1280, height: 800 };
  const browser = await launch(cfg.watch);
  const ctx = await browser.newContext({ viewport: view, deviceScaleFactor: 2, isMobile: !!cfg.phone, hasTouch: !!cfg.phone,
    ...(cfg.storageState ? { storageState: cfg.storageState } : {}) });
  const eyes = await (await browser.newContext({ viewport: view, deviceScaleFactor: 1 })).newPage();
  const rand = rng(Number(cfg.seed));
  const run = { version: 1, name: cfg.name, url: cfg.url, title: '', goal: cfg.goal, device: cfg.phone ? 'phone' : 'computer', view,
    startPatience: cfg.patience, patience: cfg.patience, check: cfg.successText || cfg.successUrl ? { text: cfg.successText, url: cfg.successUrl } : null,
    goalMetAt: null, verdict: null, steps: [], startedAt: new Date().toISOString() };
  let page, dialog = null, dialogSeen, frame = 0, lastPng = null, lastSee = null, finished = false;
  const dialogSoon = () => new Promise((r) => { dialogSeen = r; });

  const adopt = (p) => {
    page = p;
    p.on('dialog', (d) => { dialog = d; dialogSeen?.(); });
    p.on('close', () => { const left = ctx.pages(); if (left.length) page = left.at(-1); });
  };
  ctx.on('page', adopt); // a new tab opens: that's simply what she sees now
  adopt(await ctx.newPage());
  let code = 0; // newer browsers throw on an empty error page, so note the status as it arrives
  page.on('response', (r) => { if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) code = r.status(); });
  try { await page.goto(cfg.url, { waitUntil: 'load', timeout: 45000 }); } catch (e) {
    if (code < 400) throw /ERR_CONNECTION_REFUSED/.test(e.message) ? new Error(`Nothing is running at ${cfg.url}. Start the app first.`) : e;
  }
  // A visit to a page that never arrived would blame the app for nothing.
  if (code >= 400) {
    throw new Error([401, 403, 429].includes(code)
      ? `The site refused Grandma's browser (HTTP ${code}), so there is nothing to test. Many big sites turn away automated browsers. Don't try to get around it.`
      : `The page answered with an error (HTTP ${code}), so there is nothing to test. Is the address right and the app running properly?`);
  }

  const save = () => fs.writeFileSync(path.join(dir, 'run.json'), JSON.stringify(run, null, 2));
  const settle = async () => {
    if (dialog) return;
    await Promise.race([page.waitForLoadState('networkidle').catch(() => {}), sleep(3000)]);
    await sleep(450);
  };
  // Aging eyes: soften the picture. 16px text survives, 12px gray does not.
  const blurred = async (png) => {
    await eyes.setViewportSize(view);
    await eyes.setContent(`<body style="margin:0;overflow:hidden;background:#fff"><img style="width:${view.width}px;height:${view.height}px;filter:blur(${cfg.blur}px) contrast(.88)" src="data:image/png;base64,${png.toString('base64')}">`);
    await eyes.evaluate(() => document.images[0].decode());
    return eyes.screenshot();
  };
  const changedPixels = (a, b) => eyes.evaluate(async ([a, b]) => {
    const px = async (s) => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode();
      const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data; };
    const [p, q] = [await px(a), await px(b)]; let n = 0;
    for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 45) n++;
    return n;
  }, [a.toString('base64'), b.toString('base64')]);

  const capture = async () => {
    if (dialog) return; // the page is frozen behind the box
    lastPng = await page.screenshot({ scale: 'css' });
    frame++;
    const id = String(frame).padStart(2, '0');
    await page.screenshot({ path: path.join(dir, `frame-${id}.jpg`), type: 'jpeg', quality: 72 });
    lastSee = path.join(dir, `see-${id}.png`);
    fs.writeFileSync(lastSee, await blurred(lastPng));
  };
  // Evidence for the developer. Goes into run.json, never to Grandma.
  const under = (x, y) => page.evaluate(([x, y]) => {
    const e = document.elementFromPoint(x, y); if (!e) return null;
    const ctl = e.closest('a,button,input,select,textarea,label,summary,[role=button],[role=link],[role=menuitem],[role=tab],[onclick]');
    const t = ctl || e, r = t.getBoundingClientRect(), s = getComputedStyle(t);
    const sel = t.id ? '#' + t.id : t.tagName.toLowerCase() + [...t.classList].slice(0, 2).map((c) => '.' + c).join('');
    return { selector: sel, text: (t.innerText || t.value && t.type !== 'password' && t.value || '').trim().replace(/\s+/g, ' ').slice(0, 80),
      ariaLabel: t.getAttribute('aria-label') || undefined, width: Math.round(r.width), height: Math.round(r.height), fontSize: s.fontSize,
      interactive: !!ctl || s.cursor === 'pointer', options: t.tagName === 'SELECT' ? [...t.options].map((o) => o.label) : undefined };
  }, [x, y]).catch(() => null);
  const goalMet = async () => {
    if (!run.check || run.goalMetAt !== null || dialog) return;
    const { text, url } = run.check;
    const okUrl = !url || page.url().includes(url);
    const okText = !text || (await page.evaluate(() => document.body.innerText).catch(() => '')).toLowerCase().includes(text.toLowerCase());
    if (okUrl && okText) run.goalMetAt = run.steps.length;
  };

  const blank = () => page.evaluate(() => !document.body?.innerText.trim() && ![...document.querySelectorAll('img,svg,canvas,video,iframe,input,button')]
    .some((e) => { const r = e.getBoundingClientRect(); return r.width > 8 && r.height > 8; })).catch(() => false);
  await settle();
  for (let i = 0; i < 16 && !dialog && await blank(); i++) await sleep(500); // slow starters get 8 more seconds
  if (!dialog && await blank()) throw new Error('The page stayed completely blank, so there is nothing to test. Open it yourself and check the browser console.');
  run.title = (await page.title()) || new URL(cfg.url).host;
  await capture(); await goalMet(); save();
  let selectHandle = null, lastDeadTap = null;

  const finish = async (how) => {
    finished = true;
    const met = run.goalMetAt !== null;
    if (how === 'done') run.verdict = run.check ? (met ? 'made_it' : 'thinks_so') : null;
    else run.verdict = met ? 'made_it_unknowingly' : 'gave_up';
    run.ending = how;
    save();
    setTimeout(async () => { await browser.close().catch(() => {}); process.exit(0); }, 150);
  };

  async function act({ cmd, args, thinks }) {
    if (cmd === 'stop') { setTimeout(async () => { await browser.close(); process.exit(0); }, 50); return 'Closed.'; }
    if (finished) return 'The visit is over.';
    if (cmd === 'look') { await capture(); return seen(''); }
    if (!thinks || thinks.trim().length < 3) throw new Error('Say what she is thinking: --thinks "..."');
    if (dialog && !['ok', 'cancel', 'giveup', 'done'].includes(cmd)) throw new Error(`A box is in the way: "${dialog.message()}". Use ok or cancel first.`);
    const step = { n: run.steps.length + 1, cmd, thinks: thinks.trim(), before: frame };
    const before = lastPng;
    let note = '', cost = COST[cmd] ?? 0, expectsChange = false;
    const go = (p) => Promise.race([p, dialogSoon()]);

    if (cmd === 'tap' || cmd === 'squint') {
      const [x, y] = args.map(Number);
      if (!(x >= 0 && y >= 0 && x < view.width && y < view.height)) throw new Error(`Point somewhere on the screen: x 0-${view.width - 1}, y 0-${view.height - 1}.`);
      Object.assign(step, { x, y });
      if (cmd === 'squint') {
        const w = Math.round(view.width / 3), h = Math.round(view.height / 4);
        const clip = { x: Math.max(0, Math.min(view.width - w, x - w / 2)), y: Math.max(0, Math.min(view.height - h, y - h / 2)), width: w, height: h };
        const p = path.join(dir, `squint-${String(step.n).padStart(2, '0')}.png`);
        await page.screenshot({ path: p, clip });
        step.target = await under(x, y);
        note = `She leans in close. That part of the screen, sharp: ${p}`;
      } else {
        const amp = cfg.phone ? 5 : 3.5; // shaky hands
        const ax = Math.max(0, Math.min(view.width - 1, x + (rand() + rand() - 1) * amp * 1.6));
        const ay = Math.max(0, Math.min(view.height - 1, y + (rand() + rand() - 1) * amp * 1.6));
        const aimed = await under(x, y); step.target = await under(ax, ay);
        step.landed = { x: Math.round(ax), y: Math.round(ay) };
        if (aimed?.interactive && step.target?.selector !== aimed.selector) { step.slipped = true; step.aimedAt = aimed; }
        selectHandle = null;
        if (step.target?.options) {
          selectHandle = await page.evaluateHandle(([x, y]) => document.elementFromPoint(x, y).closest('select'), [ax, ay]);
          note = `A list drops down: ${step.target.options.map((o) => `"${o}"`).join(', ')}. Pick with: choose "<option>"`;
        } else expectsChange = true;
        if (!step.target?.options) await go(cfg.phone ? page.touchscreen.tap(ax, ay) : (async () => { await page.mouse.move(ax, ay, { steps: 6 }); await page.mouse.click(ax, ay); })());
      }
    } else if (cmd === 'type') {
      const f = await page.evaluate(() => { let e = document.activeElement; while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement;
        return { edit: !!e && (e.isContentEditable || /^(INPUT|TEXTAREA|IFRAME)$/.test(e.tagName)), secret: e?.type === 'password' }; });
      step.text = f.secret ? '•'.repeat(args[0].length) : args[0];
      if (f.edit) await go(page.keyboard.type(args[0], { delay: 25 })); else { note = 'She types, but no letters appear anywhere.'; expectsChange = true; }
    } else if (cmd === 'enter') { expectsChange = true; await go(page.keyboard.press('Enter')); }
    else if (cmd === 'choose') {
      if (!selectHandle) throw new Error('No list is open.');
      step.text = args[0]; await go(selectHandle.asElement().selectOption({ label: args[0] })); selectHandle = null;
    } else if (cmd === 'scroll') {
      if (!['down', 'up'].includes(args[0])) throw new Error('scroll down, or scroll up');
      step.text = args[0]; const dy = view.height * 0.65 * (args[0] === 'up' ? -1 : 1);
      if (cfg.phone) await page.evaluate((dy) => { // touch devices have no wheel: scroll whatever is under her thumb
        let e = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
        while (e && !(e.scrollHeight > e.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(e).overflowY))) e = e.parentElement;
        (e || document.scrollingElement).scrollBy(0, dy); }, dy);
      else { await page.mouse.move(view.width / 2, view.height / 2); await page.mouse.wheel(0, dy); }
      expectsChange = true;
    } else if (cmd === 'back') { expectsChange = true; await go(page.goBack({ timeout: 8000 }).catch(() => null));
      if (!dialog && page.url() === 'about:blank') await page.goForward().catch(() => null); } // nothing before the first page
    else if (cmd === 'wait') await sleep(3000);
    else if (cmd === 'ok' || cmd === 'cancel') {
      if (!dialog) throw new Error('There is no box to answer.');
      const d = dialog; dialog = null; step.text = d.message(); await (cmd === 'ok' ? d.accept() : d.dismiss());
    } else if (cmd !== 'done' && cmd !== 'giveup') throw new Error(`Grandma doesn't know how to "${cmd}".`);

    if (cmd !== 'done' && cmd !== 'giveup' && cmd !== 'squint') { await settle(); await capture(); }
    if (dialog) { step.dialog = dialog.message(); step.changed = true; note = `A box pops up: "${dialog.message()}"${dialog.type() === 'alert' ? ' (answer with: ok)' : ' (answer with: ok or cancel)'}`; }
    else if (expectsChange) {
      step.changed = (await changedPixels(before, lastPng)) > 30;
      if (!step.changed) {
        cost += NOTHING_HAPPENED; note ||= 'Nothing seems to happen.';
        const same = lastDeadTap && step.x !== undefined && Math.hypot(step.x - lastDeadTap.x, step.y - lastDeadTap.y) < 25;
        if (same) { cost += 5; note = 'Still nothing. Same spot, same result.'; }
        lastDeadTap = step.x !== undefined ? step : null;
      } else { lastDeadTap = null; note ||= 'The screen changed.'; }
    }
    step.after = frame;
    run.patience = step.patience = Math.max(0, run.patience - cost);
    run.steps.push(step);
    await goalMet();
    if (cmd === 'done') { await finish('done'); return 'She puts her glasses down. The visit is over.'; }
    if (cmd === 'giveup') { await finish('giveup'); return 'She closes the lid and goes to make tea. The visit is over.'; }
    if (run.patience <= 0 || run.steps.length >= MAX_STEPS) { await finish('patience'); return 'That was her last bit of patience. The visit is over.'; }
    save();
    return seen(note, cmd === 'squint');
  }
  const seen = (note, skipSee) => [note, `Patience: ${run.patience}/${run.startPatience}`, skipSee ? '' : `What she sees now: ${lastSee}`].filter(Boolean).join('\n');

  let queue = Promise.resolve(), idle;
  const nap = () => { clearTimeout(idle); idle = setTimeout(async () => { save(); await browser.close(); process.exit(0); }, 20 * 60e3); };
  nap();
  const server = http.createServer((req, res) => {
    if (req.headers.authorization !== cfg.token) { res.writeHead(403).end(); return; }
    let body = '';
    req.on('data', (c) => { body += c; }).on('end', () => {
      nap();
      queue = queue.then(() => act(JSON.parse(body))).then((t) => res.end(JSON.stringify({ text: t })), (e) => res.end(JSON.stringify({ error: e.message.split('\n')[0] })));
    });
  });
  server.listen(0, '127.0.0.1', () => {
    fs.writeFileSync(CURRENT, JSON.stringify({ port: server.address().port, token: cfg.token, name: cfg.name }), { mode: 0o600 });
    process.send?.({ ready: true, first: seen('') });
    process.disconnect?.();
  });
}

async function send(msg) {
  let cur;
  try { cur = JSON.parse(fs.readFileSync(CURRENT, 'utf8')); } catch { die('No visit is running. Use start first.'); }
  let r;
  try { r = await (await fetch(`http://127.0.0.1:${cur.port}`, { method: 'POST', headers: { authorization: cur.token }, body: JSON.stringify(msg) })).json(); }
  catch { die('The visit is over (the browser is closed).'); }
  if (r.error) die(r.error);
  console.log(r.text);
}

// ---------------------------------------------------------------- commands

function readFindings(file) {
  const f = file ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  if (!Array.isArray(f) || f.some((x) => !x.title || !x.fix)) die('Findings must be a JSON array of {title, step, why, where, fix, lesson}');
  return f;
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { pos, opt } = parse(rest);
  if (!cmd || cmd === 'help' || cmd === '--help') return console.log(HELP);
  if (cmd === '__serve') {
    try { await serve(JSON.parse(process.env.GRANDMA_CFG)); }
    catch (e) { process.send ? process.send({ error: e.message }, () => process.exit(1)) : die(e.message); }
    return;
  }
  if (cmd === 'setup') {
    fs.mkdirSync(CACHE, { recursive: true });
    const sh = (c, a) => new Promise((ok, no) => spawn(c, a, { cwd: CACHE, stdio: 'inherit', shell: process.platform === 'win32' }).on('exit', (n) => (n ? no(new Error(`${c} failed`)) : ok())));
    if (!loadPlaywright()) await sh('npm', ['install', '--no-audit', '--no-fund', '--prefix', '.', 'playwright']);
    try { await (await launch()).close(); } catch { await sh('npx', ['playwright', 'install', 'chromium']); await (await launch()).close(); }
    return console.log('Ready.');
  }
  if (cmd === 'start') {
    const url = pos[0];
    if (!url || !opt.goal) die('Usage: start <url> --goal "what she wants to do"');
    let local; try { local = isLocal(url); } catch { die(`Not a web address: ${url}`); }
    if (!local && !opt['allow-remote']) die(`${url} isn't on this computer. Grandma presses real buttons. If the owner is fine with that, add --allow-remote.`);
    const patience = Number(opt.patience ?? 100);
    if (!(patience > 0)) die('--patience must be a number above 0');
    fs.mkdirSync(ROOT, { recursive: true });
    fs.writeFileSync(path.join(ROOT, '.gitignore'), '*\n');
    if (fs.existsSync(CURRENT)) { // politely close a visit that was left open
      const cur = JSON.parse(fs.readFileSync(CURRENT, 'utf8'));
      await fetch(`http://127.0.0.1:${cur.port}`, { method: 'POST', headers: { authorization: cur.token }, body: '{"cmd":"stop"}' }).catch(() => {});
    }
    const name = `run-${Number((latestRun() || 'run-0').slice(4)) + 1}`;
    fs.mkdirSync(runDir(name));
    const cfg = { url, name, goal: opt.goal, phone: opt.phone, watch: opt.watch, patience, blur: Number(opt.blur ?? 1.9), seed: Number(opt.seed ?? 77),
      successText: opt['success-text'], successUrl: opt['success-url'], storageState: opt['storage-state'], token: crypto.randomUUID() };
    const log = fs.openSync(path.join(runDir(name), 'browser.log'), 'w');
    const kid = spawn(process.execPath, [SELF, '__serve'], { detached: true, stdio: ['ignore', log, log, 'ipc'], env: { ...process.env, GRANDMA_CFG: JSON.stringify(cfg) } });
    const m = await new Promise((r) => { kid.on('message', r); kid.on('exit', () => r({ error: `The browser stopped. See ${path.join(runDir(name), 'browser.log')}` })); });
    if (m.error) { fs.rmSync(path.join(runDir(name)), { recursive: true }); die(m.error); }
    kid.unref();
    return console.log(`Visit ${name} has started.\n${m.first}`);
  }
  if (cmd === 'verdict') {
    const name = opt.run || latestRun(); if (!name) die('No visits yet.');
    if (!VERDICTS.includes(pos[0])) die(`Verdict is one of: ${VERDICTS.join(', ')}`);
    const run = readRun(name);
    if (!run.ending) die('The visit is still going.');
    if (run.check) die(`This visit had a success check; the verdict is ${run.verdict}.`);
    run.verdict = pos[0];
    fs.writeFileSync(path.join(runDir(name), 'run.json'), JSON.stringify(run, null, 2));
    return console.log(`${name}: ${run.verdict}`);
  }
  const LESSONS = path.join(process.cwd(), 'GRANDMA.md');
  if (cmd === 'lessons') {
    const all = readLessons(LESSONS);
    return console.log(all.length ? all.map((l) => `- ${l.rule}\n  ${status(l)}.`).join('\n') : 'No lessons yet.');
  }
  if (cmd === 'learn') {
    const name = opt.run || latestRun(); if (!name) die('No visits yet.');
    const run = readRun(name), before = opt.before ? readRun(opt.before) : null;
    if (!run.verdict) die('That visit has no verdict yet.');
    if (before && (before.goal !== run.goal || before.device !== run.device)) die(`${opt.before} was a different errand or screen, so it proves nothing about this one.`);
    const news = learn({ file: LESSONS, run, findings: readFindings(opt.findings), before });
    return console.log(news.length ? `${news.join('\n')}\nSaved in ${LESSONS}` : 'Nothing new to learn.');
  }
  if (cmd === 'badge') {
    const name = opt.run || latestRun(); if (!name) die('No visits yet.');
    const run = readRun(name); if (!run.verdict) die('That visit has no verdict yet.');
    const out = opt.out || 'grandma', url = out.split(path.sep).join('/');
    const b = makeBadge({ dir: runDir(name), run, out, replay: opt.replay });
    return console.log(`${b.says}\nSaved in ${out}: ${b.files.join(', ')}\nFor the top of the README:\n\n[![What Grandma thinks](${url}/badge.svg)](${url}/README.md)`);
  }
  if (cmd === 'teach') {
    const file = pos[0] || (!fs.existsSync('CLAUDE.md') && fs.existsSync('AGENTS.md') ? 'AGENTS.md' : 'CLAUDE.md');
    return console.log(teach(file) ? `${file} now points to GRANDMA.md.` : `${file} already points to GRANDMA.md.`);
  }
  if (cmd === 'report') {
    const name = opt.run || latestRun(); if (!name) die('No visits yet.');
    const run = readRun(name);
    if (!run.ending) die('The visit is still going. She has to finish or give up first.');
    if (!run.verdict) die(`She says she's done, but nobody checked. Look at the last frame-*.jpg in ${runDir(name)}, then run: verdict made_it  (or: verdict thinks_so)`);
    const findings = readFindings(opt.findings);
    const before = opt.before ? scoreRun(readRun(opt.before)) : null;
    const out = await renderReport({ dir: runDir(name), run, findings, before, quote: Number(opt.quote) || null, launch, video: !opt['no-video'] });
    const s = scoreRun(run);
    return console.log([`Grade: ${s.grade} (${s.label})`, `Steps: ${s.steps}, patience left: ${s.patience}%`, ...out].join('\n'));
  }
  await send({ cmd, args: pos, thinks: opt.thinks });
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === SELF) main().catch((e) => die(e.message));
