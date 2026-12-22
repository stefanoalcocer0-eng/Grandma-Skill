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
import { FAMILY, whoIs, outOfReach } from './family.mjs';
import { familyCard } from './family-card.mjs';

const SELF = fileURLToPath(import.meta.url);
const CACHE = path.join(os.homedir(), '.cache', 'grandma');
const ROOT = path.resolve(process.env.GRANDMA_DIR || '.grandma');
const currentFile = (who) => path.join(ROOT, `current-${who}.json`);

export const COST = { tap: 3, drag: 3, type: 2, enter: 2, scroll: 2, squint: 4, back: 5, wait: 3, choose: 2, ok: 1, cancel: 1 };
export const NOTHING_HAPPENED = 7; // extra, on top of the action
const MAX_STEPS = 45;
const VERDICTS = ['made_it', 'made_it_unknowingly', 'thinks_so', 'gave_up'];

const HELP = `grandma - a browser with Grandma's limits built in

For whoever runs the test:
  setup                          install the browser into ~/.cache/grandma (only if missing)
  start <url> --goal "..."       open the page. Options:
      --as teen                  who visits: grandma (default), teen or dad. Put --as on their
                                 other commands too. Several people can visit at once.
      --phone                    phone-sized screen with touch (teen and dad always have one)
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
  family --runs run-1,run-2,run-3 [--quotes 3,2,5]   one picture with everyone's grade
  badge [--replay] [--out grandma]   a README badge and the page it opens.
      --replay                   put the video on that page (it shows her screens)
  stop                           close the browser without finishing

For the visitor (every one needs --thinks "..."):
  look                           see the screen again
  tap <x> <y>                    choose "<option>"        ok | cancel  (pop-up boxes)
  drag <x> <y> <x> <y> [...]     press, move through those points, let go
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
function latestRun(who) {
  let all = fs.existsSync(ROOT) ? fs.readdirSync(ROOT).filter((d) => /^run-\d+$/.test(d)) : [];
  if (who) all = all.filter((d) => { try { return (readRun(d).who ?? 'grandma') === who; } catch { return false; } });
  return all.sort((a, b) => a.slice(4) - b.slice(4)).pop();
}

// ---------------------------------------------------------------- the browser

async function serve(cfg) {
  const dir = runDir(cfg.name), me = whoIs(cfg.who);
  const view = cfg.phone ? { width: 390, height: 844 } : { width: 1280, height: 800 };
  const browser = await launch(cfg.watch);
  const ctx = await browser.newContext({ viewport: view, deviceScaleFactor: 2, isMobile: !!cfg.phone, hasTouch: !!cfg.phone,
    ...(cfg.storageState ? { storageState: cfg.storageState } : {}) });
  const eyes = await (await browser.newContext({ viewport: view, deviceScaleFactor: 1 })).newPage();
  const rand = rng(Number(cfg.seed));
  const run = { version: 2, who: cfg.who, name: cfg.name, url: cfg.url, title: '', goal: cfg.goal, device: cfg.phone ? 'phone' : 'computer', view,
    startPatience: cfg.patience, patience: cfg.patience, check: cfg.successText || cfg.successUrl ? { text: cfg.successText, url: cfg.successUrl } : null,
    goalMetAt: null, verdict: null, steps: [], startedAt: new Date().toISOString() };
  let page, dialog = null, dialogSeen, frame = 0, lastPng = null, lastSee = null, finished = false;
  let lastMethod = 'GET';
  const dialogSoon = () => new Promise((r) => { dialogSeen = r; });

  const adopt = (p) => {
    page = p;
    p.on('request', (r) => { if (r.isNavigationRequest() && r.frame() === p.mainFrame()) lastMethod = r.method(); });
    p.on('dialog', (d) => { dialog = d; dialogSeen?.(); });
    p.on('close', () => { const left = ctx.pages(); if (left.length) page = left.at(-1); });
  };
  ctx.on('page', adopt); // a new tab opens: that's simply what she sees now
  adopt(await ctx.newPage());
  let code = 0; // newer browsers throw on an empty error page, so note the status as it arrives
  page.on('response', (r) => { if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) code = r.status(); });
  const opened = Date.now();
  try { await page.goto(cfg.url, { waitUntil: 'load', timeout: 45000 }); } catch (e) {
    if (code < 400) throw /ERR_CONNECTION_REFUSED/.test(e.message) ? new Error(`Nothing is running at ${cfg.url}. Start the app first.`) : e;
  }
  // A visit to a page that never arrived would blame the app for nothing.
  const firstLoad = Date.now() - opened;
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
  // The teen skims: long blocks of text become scribbles in the picture they get.
  const scribbles = () => page.evaluate((max) => {
    const out = [], seen = new Set(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      let e = n.parentElement; if (!e || !n.data.trim()) continue;
      while (e.parentElement && getComputedStyle(e).display.startsWith('inline')) e = e.parentElement;
      if (seen.has(e)) continue; seen.add(e);
      const own = [...e.childNodes].filter((c) => c.nodeType === 3 || (c.nodeType === 1 && getComputedStyle(c).display.startsWith('inline') && !c.matches('button,input,select')));
      if (own.map((c) => c.textContent).join(' ').trim().split(/\s+/).length <= max) continue;
      let bg = '#fff'; // hide the words in the page's own color, dark pages included
      for (let p = e; p; p = p.parentElement) { const c = getComputedStyle(p).backgroundColor; if (!/^rgba\(.*, 0\)$|^transparent$/.test(c)) { bg = c; break; } }
      const range = document.createRange();
      for (const c of own) { range.selectNodeContents(c);
        for (const r of range.getClientRects()) {
          if (r.width < 4 || r.bottom < 0 || r.top > innerHeight) continue;
          const top = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)));
          if (top && (e.contains(top) || top.contains(e))) out.push([...[r.left, r.top, r.width, r.height].map(Math.round), bg]);
        } }
    }
    return out;
  }, me.skims).catch(() => []);
  const blurred = async (png) => {
    const lines = me.skims ? await scribbles() : [];
    await eyes.setViewportSize(view);
    await eyes.setContent(`<body style="margin:0;overflow:hidden;background:#fff"><img style="width:${view.width}px;height:${view.height}px;filter:blur(${cfg.blur}px) contrast(${me.contrast})" src="data:image/png;base64,${png.toString('base64')}">${lines.map(([x, y, w, h, bg]) => `<i style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${/^[\w(),.% #/-]+$/.test(bg) ? bg : '#fff'}"><i style="position:absolute;inset:28% 0;background:#9a9daa;opacity:.6;border-radius:9px"></i></i>`).join('')}`);
    await eyes.evaluate(() => document.images[0].decode());
    return eyes.screenshot();
  };
  // Tickers, carousels and spinners move without her. Whatever was already moving before she acted doesn't count as an answer.
  // Neither does a highlight: hover first, then only what the press itself adds counts, or what hovering opened elsewhere.
  const watchFor = async (at) => {
    let rest, own;
    if (at) {
      rest = await page.screenshot({ scale: 'css' });
      own = await page.evaluate(([x, y]) => { let e = document.elementFromPoint(x, y), r = [x, y, x, y]; const area = innerWidth * innerHeight;
        for (; e; e = e.parentElement) { const b = e.getBoundingClientRect(); if (b.width * b.height > area * 0.5) break; r = [Math.min(r[0], b.left), Math.min(r[1], b.top), Math.max(r[2], b.right), Math.max(r[3], b.bottom)]; } return [r[0] - 12, r[1] - 12, r[2] + 12, r[3] + 12]; }, at).catch(() => null);
      await page.mouse.move(...at, { steps: 4 }); await sleep(350);
    }
    const box = () => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations === Infinity).map((a) => {
      let r = a.effect.target?.getBoundingClientRect(); if (!r) return null; let [l, t, x, y] = [r.left, r.top, r.right, r.bottom];
      for (let e = a.effect.target.parentElement; e; e = e.parentElement) if (getComputedStyle(e).overflow !== 'visible') { r = e.getBoundingClientRect(); l = Math.max(l, r.left); t = Math.max(t, r.top); x = Math.min(x, r.right); y = Math.min(y, r.bottom); }
      return x > l && y > t ? [l, t, x, y] : null; }).filter(Boolean)).catch(() => []);
    const first = await page.screenshot({ scale: 'css' }); await sleep(250);
    const still = await page.screenshot({ scale: 'css' }), boxes = await box();
    return { first, still, boxes, opened: !!own && (await changedPixels({ first, still, boxes: [...boxes, own] }, rest, still)) > 30 };
  };
  const changedPixels = ({ first, still, boxes }, from, to) => eyes.evaluate(async ([m1, m2, a, b, boxes]) => {
    const px = async (s) => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode();
      const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data; };
    const [o, u, p, q] = [await px(m1), await px(m2), await px(a), await px(b)], W = innerWidth, H = p.length / 4 / W, B = 16, cols = Math.ceil(W / B), busy = new Uint8Array(cols * Math.ceil(H / B));
    const differ = (c, d, i) => Math.abs(c[i] - d[i]) + Math.abs(c[i + 1] - d[i + 1]) + Math.abs(c[i + 2] - d[i + 2]) > 45, block = (i) => Math.floor(i / 4 / W / B) * cols + Math.floor(i / 4 % W / B);
    for (let i = 0; i < p.length; i += 4) if (differ(o, u, i)) busy[block(i)] = 1;
    const moving = [...busy.keys()].filter((k) => busy[k]); // and a little margin around it
    for (const k of moving) for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) { const c = k % cols + dx, t = k + dy * cols + dx; if (c >= 0 && c < cols && t >= 0 && t < busy.length) busy[t] = 1; }
    for (const [l, t, x, y] of boxes) for (let c = Math.max(0, Math.floor(l / B)); c < Math.min(cols, x / B); c++) for (let w = Math.max(0, Math.floor(t / B)); w < Math.min(H / B, y / B); w++) busy[w * cols + c] = 1;
    if (busy.reduce((s, v) => s + v, 0) > busy.length * 0.6) busy.fill(0); // everything moves: give the app the benefit of the doubt
    let n = 0; for (let i = 0; i < p.length; i += 4) if (!busy[block(i)] && differ(p, q, i)) n++;
    return n;
  }, [first, still, from, to].map((x) => x.toString('base64')).concat([boxes]));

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
  if (me.slow && firstLoad > 2000) { run.firstLoadMs = firstLoad; run.patience = Math.max(1, run.patience - Math.min(20, Math.floor(firstLoad / 1000 - 1) * me.slow)); save(); }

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
    if (!thinks || thinks.trim().length < 3) throw new Error('Say what you are thinking: --thinks "..."');
    if (dialog && !['ok', 'cancel', 'giveup', 'done'].includes(cmd)) throw new Error(`A box is in the way: "${dialog.message()}". Use ok or cancel first.`);
    const step = { n: run.steps.length + 1, cmd, thinks: thinks.trim(), before: frame };
    let before = !dialog && ['type', 'enter', 'scroll', 'back'].includes(cmd) ? await watchFor() : null;
    let note = '', cost = me.cost?.[cmd] ?? COST[cmd] ?? 0, expectsChange = false;
    let began = Date.now(), loaded = 0; const onLoad = () => { loaded = Date.now() - began; };
    const watched = page; watched.on('load', onLoad);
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
        note = `${me.closer} That part of the screen, sharp: ${p}`;
      } else {
        const far = me.stretch && outOfReach(x, y, view);
        const amp = me.shake[cfg.phone ? 1 : 0] * (far ? 1.6 : 1); // nobody taps the exact middle
        if (far) { step.stretch = true; cost += me.stretch; }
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
        if (!step.target?.options) { before = await watchFor([ax, ay]); began = Date.now(); }
        if (!step.target?.options) await go(cfg.phone ? page.touchscreen.tap(ax, ay) : (async () => { await page.mouse.move(ax, ay, { steps: 6 }); await page.mouse.click(ax, ay); })());
      }
    } else if (cmd === 'drag') { // drawing, sliders, sorting, maps
      const n = args.map(Number), pts = [];
      for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]);
      if (n.length % 2 || pts.length < 2 || pts.some(([x, y]) => !(x >= 0 && y >= 0 && x < view.width && y < view.height))) throw new Error(`Say where to start and where to go, all on the screen: drag 100 200 300 200. x 0-${view.width - 1}, y 0-${view.height - 1}.`);
      const far = me.stretch && pts.some(([x, y]) => outOfReach(x, y, view)), amp = me.shake[cfg.phone ? 1 : 0] * (far ? 1.6 : 1);
      if (far) { step.stretch = true; cost += me.stretch; }
      const line = pts.map(([x, y]) => [[x, view.width], [y, view.height]].map(([v, max]) => Math.max(0, Math.min(max - 1, v + (rand() + rand() - 1) * amp * 1.6))));
      Object.assign(step, { x: pts[0][0], y: pts[0][1], path: line.map((p) => p.map(Math.round)), landed: { x: Math.round(line[0][0]), y: Math.round(line[0][1]) } });
      step.target = await under(...line[0]); selectHandle = null; expectsChange = true;
      const moves = line.slice(1).flatMap(([x, y], i) => { const [a, b] = line[i], k = Math.max(4, Math.min(24, Math.ceil(Math.hypot(x - a, y - b) / 12)));
        return Array.from({ length: k }, (_, j) => [a + (x - a) * (j + 1) / k, b + (y - b) * (j + 1) / k]); });
      before = await watchFor(line[0]); began = Date.now();
      await go((async () => {
        if (cfg.phone) { // a real finger, so a page that scrolls under it does that here too
          const cdp = await page.context().newCDPSession(page), touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
          try { await touch('touchStart', line[0]); for (const m of moves) { await touch('touchMove', m); await sleep(8); } await touch('touchEnd'); } finally { await cdp.detach().catch(() => {}); }
        } else { await page.mouse.move(...line[0], { steps: 4 }); await page.mouse.down(); for (const m of moves) await page.mouse.move(...m); await page.mouse.up(); }
      })());
    } else if (cmd === 'type') {
      const f = await page.evaluate(() => { let e = document.activeElement; while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement;
        return { edit: !!e && (e.isContentEditable || /^(INPUT|TEXTAREA|IFRAME)$/.test(e.tagName)), secret: e?.type === 'password' }; });
      if (me.typing) cost += Math.floor(args[0].length / me.typing);
      step.text = f.secret ? '•'.repeat(args[0].length) : args[0];
      if (f.edit) await go(page.keyboard.type(args[0], { delay: 25 })); else { note = 'Typing does nothing: no letters appear anywhere.'; expectsChange = true; }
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
    } else if (cmd !== 'done' && cmd !== 'giveup') throw new Error(`${me.name} doesn't know how to "${cmd}".`);

    if (cmd !== 'done' && cmd !== 'giveup' && cmd !== 'squint') { await settle(); await capture(); }
    if (dialog) { step.dialog = dialog.message(); step.changed = true; note = `A box pops up: "${dialog.message()}"${dialog.type() === 'alert' ? ' (answer with: ok)' : ' (answer with: ok or cancel)'}`; }
    else if (expectsChange) {
      step.changed = before.opened || (await changedPixels(before, before.still, lastPng)) > 30;
      if (!step.changed) {
        cost += me.nothing ?? NOTHING_HAPPENED; note ||= 'Nothing seems to happen.';
        const same = lastDeadTap && step.x !== undefined && Math.hypot(step.x - lastDeadTap.x, step.y - lastDeadTap.y) < 25;
        if (same) { cost += 5; note = 'Still nothing. Same spot, same result.'; }
        lastDeadTap = step.x !== undefined ? step : null;
      } else { lastDeadTap = null; note ||= 'The screen changed.'; }
    }
    watched.off('load', onLoad);
    if (me.slow && loaded > 2000) { step.loadMs = loaded; cost += Math.min(20, Math.floor(loaded / 1000 - 1) * me.slow); note += ` It took ${Math.round(loaded / 1000)} seconds.`; }
    run.patience = step.patience = Math.max(0, run.patience - cost);
    run.steps.push(step);
    await goalMet();
    if (me.baby?.includes(step.n) && !['done', 'giveup'].includes(cmd) && !dialog && run.patience > 0) {
      // Phones drop pages left in the background. Never reload a page that was the answer to a sent form: that would send it again.
      if (lastMethod === 'GET') { await page.reload({ waitUntil: 'load', timeout: 20000 }).catch(() => {}); step.baby = 'reloaded'; } else step.baby = 'paused';
      await settle(); await capture(); lastDeadTap = null; selectHandle = null;
      note += step.baby === 'reloaded' ? ' Then the baby starts crying. When he picks the phone up again, the page has loaded afresh.' : ' Then the baby starts crying, and it takes him a while to get back.';
    }
    step.after = frame;
    if (cmd === 'done') { await finish('done'); return `${me.done} The visit is over.`; }
    if (cmd === 'giveup') { await finish('giveup'); return `${me.quit} The visit is over.`; }
    if (run.patience <= 0 || run.steps.length >= MAX_STEPS) { await finish('patience'); return `${me.out} The visit is over.`; }
    save();
    return seen(note, cmd === 'squint');
  }
  const seen = (note, skipSee) => [note, `Patience: ${run.patience}/${run.startPatience}`, skipSee ? '' : `What you see now: ${lastSee}`].filter(Boolean).join('\n');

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
    fs.writeFileSync(currentFile(cfg.who), JSON.stringify({ port: server.address().port, token: cfg.token, name: cfg.name }), { mode: 0o600 });
    process.send?.({ ready: true, first: seen('') });
    process.disconnect?.();
  });
}

async function send(msg, who) {
  let cur;
  try { cur = JSON.parse(fs.readFileSync(currentFile(who), 'utf8')); } catch { die('No visit is running. Use start first.'); }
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
  const { pos: words, opt } = parse(process.argv.slice(2).map((a) => (a === '--help' ? 'help' : a)));
  const [cmd, ...pos] = words;
  if (opt.as && !FAMILY[opt.as]) die(`Nobody called "${opt.as}". There's: ${Object.keys(FAMILY).join(', ')}`);
  const who = opt.as || 'grandma', me = whoIs(who);
  if (!cmd || cmd === 'help') return console.log(HELP);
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
    if (!local && !opt['allow-remote']) die(`${url} isn't on this computer. ${me.name} presses real buttons. If the owner is fine with that, add --allow-remote.`);
    const patience = Number(opt.patience ?? me.patience);
    if (!(patience > 0)) die('--patience must be a number above 0');
    fs.mkdirSync(ROOT, { recursive: true });
    fs.writeFileSync(path.join(ROOT, '.gitignore'), '*\n');
    if (fs.existsSync(currentFile(who))) { // politely close a visit that was left open
      const cur = JSON.parse(fs.readFileSync(currentFile(who), 'utf8'));
      await fetch(`http://127.0.0.1:${cur.port}`, { method: 'POST', headers: { authorization: cur.token }, body: '{"cmd":"stop"}' }).catch(() => {});
    }
    const name = `run-${Number((latestRun() || 'run-0').slice(4)) + 1}`;
    fs.mkdirSync(runDir(name));
    const cfg = { url, name, who, goal: opt.goal, phone: opt.phone || me.phone, watch: opt.watch, patience, blur: Number(opt.blur ?? me.blur), seed: Number(opt.seed ?? 77),
      successText: opt['success-text'], successUrl: opt['success-url'], storageState: opt['storage-state'], token: crypto.randomUUID() };
    const log = fs.openSync(path.join(runDir(name), 'browser.log'), 'w');
    const kid = spawn(process.execPath, [SELF, '__serve'], { detached: true, stdio: ['ignore', log, log, 'ipc'], env: { ...process.env, GRANDMA_CFG: JSON.stringify(cfg) } });
    const m = await new Promise((r) => { kid.on('message', r); kid.on('exit', () => r({ error: `The browser stopped. See ${path.join(runDir(name), 'browser.log')}` })); });
    if (m.error) { fs.rmSync(path.join(runDir(name)), { recursive: true }); die(m.error); }
    kid.unref();
    return console.log(`${me.name}'s visit, ${name}, has started.\n${m.first}`);
  }
  if (cmd === 'verdict') {
    const name = opt.run || latestRun(who); if (!name) die('No visits yet.');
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
    const name = opt.run || latestRun(who); if (!name) die('No visits yet.');
    const run = readRun(name), before = opt.before ? readRun(opt.before) : null;
    if (!run.verdict) die('That visit has no verdict yet.');
    if (before && (before.goal !== run.goal || before.device !== run.device)) die(`${opt.before} was a different errand or screen, so it proves nothing about this one.`);
    const news = learn({ file: LESSONS, run, findings: readFindings(opt.findings), before });
    return console.log(news.length ? `${news.join('\n')}\nSaved in ${LESSONS}` : 'Nothing new to learn.');
  }
  if (cmd === 'family') {
    const names = (opt.runs || '').split(',').filter(Boolean), quotes = (opt.quotes || '').split(',').map(Number);
    if (names.length < 2) die('Usage: family --runs run-1,run-2,run-3 [--quotes 3,2,5]');
    const visits = names.map((n, i) => ({ run: readRun(n), quote: quotes[i] || null }));
    const bad = visits.find((v) => !v.run.verdict); if (bad) die(`${bad.run.name} has no verdict yet.`);
    if (new Set(visits.map((v) => v.run.goal)).size > 1) die('They were on different errands, so their grades can\'t be compared.');
    const file = path.join(ROOT, `family-${names.join('-')}.png`.replace(/run-/g, ''));
    await familyCard({ visits, file, launch });
    return console.log(`${visits.map(({ run }) => `${whoIs(run.who).name}: ${scoreRun(run).grade} (${scoreRun(run).label})`).join('\n')}\nCard: ${file}`);
  }
  if (cmd === 'badge') {
    const name = opt.run || latestRun(who); if (!name) die('No visits yet.');
    const run = readRun(name); if (!run.verdict) die('That visit has no verdict yet.');
    if ((run.who ?? 'grandma') !== 'grandma') die("The badge is Grandma's. Use one of her visits.");
    const out = opt.out || 'grandma', url = out.split(path.sep).join('/');
    const b = makeBadge({ dir: runDir(name), run, out, replay: opt.replay });
    return console.log(`${b.says}\nSaved in ${out}: ${b.files.join(', ')}\nFor the top of the README:\n\n[![What Grandma thinks](${url}/badge.svg)](${url}/README.md)`);
  }
  if (cmd === 'teach') {
    const file = pos[0] || (!fs.existsSync('CLAUDE.md') && fs.existsSync('AGENTS.md') ? 'AGENTS.md' : 'CLAUDE.md');
    return console.log(teach(file) ? `${file} now points to GRANDMA.md.` : `${file} already points to GRANDMA.md.`);
  }
  if (cmd === 'report') {
    const name = opt.run || latestRun(who); if (!name) die('No visits yet.');
    const run = readRun(name);
    if (!run.ending) die('The visit is still going. She has to finish or give up first.');
    if (!run.verdict) die(`She says she's done, but nobody checked. Look at the last frame-*.jpg in ${runDir(name)}, then run: verdict made_it  (or: verdict thinks_so)`);
    const findings = readFindings(opt.findings);
    const before = opt.before ? scoreRun(readRun(opt.before)) : null;
    const out = await renderReport({ dir: runDir(name), run, findings, before, quote: Number(opt.quote) || null, launch, video: !opt['no-video'] });
    const s = scoreRun(run);
    return console.log([`Grade: ${s.grade} (${s.label})`, `Steps: ${s.steps}, patience left: ${s.patience}%`, ...out].join('\n'));
  }
  await send({ cmd, args: pos, thinks: opt.thinks }, who);
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === SELF) main().catch((e) => die(e.message));
