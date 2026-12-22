// One picture with everyone who visited: face, grade, best line.
import fs from 'node:fs';
import { scoreRun } from './report.mjs';
import { whoIs } from './family.mjs';

export async function familyCard({ visits, file, launch }) {
  const people = visits.map(({ run, quote }) => {
    const s = (quote && run.steps[quote - 1]) || run.steps.find((x) => x.changed === false) || run.steps.at(-1);
    return { who: run.who ?? 'grandma', quote: s?.thinks ?? '', ...scoreRun(run), name: whoIs(run.who).name };
  });
  const data = JSON.stringify({ people, title: visits[0].run.title.slice(0, 40), goal: visits[0].run.goal }).replace(/</g, '\\u003c');
  const html = `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;width:1200px;padding:40px 44px 44px;color:#2a1c33;font-family:ui-rounded,"SF Pro Rounded",Nunito,"Segoe UI",system-ui,sans-serif;background:#cfdcd2 radial-gradient(circle at 12px 12px,#c2d2c7 3px,transparent 3.5px) 0 0/44px 44px}
h1{font-size:46px;letter-spacing:-.02em;line-height:1.1;margin:0 0 4px}p{margin:0;font-size:22px}main{display:flex;gap:22px;margin-top:26px}
section{flex:1;min-width:0;background:#fff;border-radius:26px;padding:24px 26px 28px;display:flex;flex-direction:column}
.top{display:flex;justify-content:space-between;align-items:center;margin-bottom:14px}.top svg{width:138px;display:block}
.g{width:96px;height:96px;border-radius:50%;border:6px solid;display:grid;place-items:center;font-size:56px;font-weight:900;transform:rotate(-8deg)}.A,.B{color:#17734a}.C,.D{color:#a35400}.F{color:#b3195b}
h2{font-size:27px;margin:0;line-height:1.2}.v{font-size:19px;font-weight:700;margin:4px 0 14px}q{font-size:21px;line-height:1.38;font-style:italic;flex:1}.n{font-size:17px;margin-top:16px;color:#5b4b63}
</style><body><script>${fs.readFileSync(new URL('./faces.js', import.meta.url), 'utf8')}
const D=${data},esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const mood={made_it:0,made_it_unknowingly:1,thinks_so:0,gave_up:2};
document.body.innerHTML='<h1>The family tried '+esc(D.title)+'</h1><p>“'+esc(D.goal)+'”</p><main>'+D.people.map(p=>'<section><div class="top">'+face(p.who,mood[p.verdict])+'<div class="g '+p.grade+'">'+p.grade+'</div></div><h2>'+esc(p.name)+'</h2><div class="v">'+esc(p.label)+'</div><q>'+esc(p.quote)+'</q><div class="n">'+p.steps+' steps · '+p.patience+'% patience left</div></section>').join('')+'</main>';
</script>`;
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
    await page.setContent(html);
    await page.screenshot({ path: file, fullPage: true });
  } finally { await browser.close(); }
}
