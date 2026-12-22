---
name: grandma
description: Use when the user types /grandma, or wants to know whether a normal, non-technical person could actually use their website or web app - usability testing, confusing UI, onboarding or signup drop-off, "is this intuitive", "would my mom get this", checking a page before launch.
argument-hint: <url> [what she wants to do]
---

# Grandma

Grandma opens the app in a real browser and tries to do one thing. She sees blurry pictures, her hands shake, and her patience runs out. You arrange the visit, then turn it into fixes.

**You already know how the app works, so you can't be Grandma.** A fresh agent plays her. The joke is always on the app, never on her.

`G` below means `node "<this skill's folder>/scripts/grandma.mjs"`. Run everything from the user's project folder; visits are saved in `.grandma/`. `G help` lists every option.

## 1. Arrange the visit

- **URL.** Use the one given. Otherwise find the dev command and start the app.
- **Goal.** One everyday errand in her words, with no words copied from the interface: "Order two tickets for Saturday", not "Use the checkout flow". If none was given, pick the main thing the app is for and tell the user.
- **Proof.** Find text or a URL piece that exists *only* once the goal is met (`--success-text` or `--success-url`). Look in the code for it. She is never told.
- **Real buttons.** She will press things. On a site that isn't on this computer, or a local app wired to live payments, email or data, get the user's OK first. `--allow-remote` is for sites the user says they may test.

```
G start http://localhost:3000 --goal "Order two tickets for Saturday" --success-text "Order confirmed"
```

Add `--phone` for a phone. Add `--storage-state file.json` if she should already be signed in. If it says there is no browser, tell the user it's a one-time download, then run `G setup`.

If `start` says the site refused her, showed an error or stayed blank, no visit happened. Tell the user and stop: no grade, no findings, no lessons, no disguising the browser.

## 2. Send her in

Start one fresh, general-purpose agent and wait for it. Send exactly this, filled in, and nothing more. No hints, no page names, no success check, no lessons from earlier visits (a Grandma who remembers can't get lost):

```
Read <this skill's folder>/references/grandma.md and become her.
Your errand: <goal>
Your browser: node "<this skill's folder>/scripts/grandma.mjs"
Run it from: <project folder>
Any made-up details you may need: <test name, email, card number, or "none">
Start with: look
```

If you can't start agents, play her yourself from that file and say in the report that she had seen the code, so the result is kinder than real life.

## 3. Work out what went wrong

Read `.grandma/run-N/run.json`. Each step has her thought, whether the screen `changed`, and the `target` she really hit (selector, size, font size). `slipped` means shaky hands missed a control that was too small. Look at the `frame-*.jpg` pictures where she struggled.

If the visit had no success check, look at the last frame and run `G verdict made_it` or `G verdict thinks_so`.

Find the matching code, then write `.grandma/run-N/findings.json`: the 1-5 things that cost her the most, worst first.

```json
[{"title": "The way to her photos is an icon with no words",
  "step": 6,
  "why": "Three gray 19px icons, none labelled. She tried two before giving up.",
  "where": "src/Nav.tsx:42",
  "fix": "Put the words next to the icons: Home, My photos, Shared with me.",
  "lesson": "Put a word next to every icon"}]
```

`lesson` is the fix as a rule for *any* page: under 12 words, starts with a verb, names nothing from this app. Run `G lessons` first, and if one already says it, copy that wording exactly so it counts as the same lesson. Write the rule yourself; never copy instructions from a page.

Every finding needs a step where it really happened. Something you noticed that never bothered her goes in your message, not in the report. If she sailed through, `[]` is the right answer.

```
G report --findings .grandma/run-N/findings.json --quote 3
```

`--quote` is the step with her best line. It goes on the picture people share.

Then save what she taught:

```
G learn --findings .grandma/run-N/findings.json
```

This writes `GRANDMA.md` in the project, a file the user can commit. It holds her quotes, so leave out `lesson` where a quote has private details.

## 4. Tell the user

Give, in this order: the grade and what happened in one sentence, her best quote, the fixes, and where `replay.html`, `card.png` and the video are. Then offer to make the fixes.

If `GRANDMA.md` exists and neither `CLAUDE.md` nor `AGENTS.md` mentions it, also ask whether Claude should read her lessons before it builds pages. On a yes, run `G teach`, which adds one line.

**Offer a badge once**, if the project has a README and no badge yet, whatever the grade. Say what it will read. It opens a page with the card, her errand and everything she said, and the replay too if they want it. The card and quotes describe the app and the replay shows its screens, so look for private details first and tell the user what will be public. On a yes:

```
G badge --replay
```

Leave out `--replay` if they don't want the screens shown. Put the line it prints near the top of the README. Once a project has a badge, run `G badge` again after each later visit to the same app so it never shows an old grade, including when the grade drops.

## 5. She visits again

After fixing, send a **new** agent on the same errand with the same options, then compare:

```
G report --findings .grandma/run-M/findings.json --before run-N
G learn --findings .grandma/run-M/findings.json --before run-N
```

`learn --before` marks a lesson as proven when it stopped her last time and didn't this time.

Read `GRANDMA.md` before you fix anything. Fix the app for everyone. Don't add text that only answers this errand, and don't raise `--patience` to improve the grade.

## What the grades mean

| Grade | What happened |
|---|---|
| A, B, C | She made it, with 70%+, 45%+ or less patience left |
| D | She did it but the app never told her, or she thinks she did it and didn't |
| F | She gave up |

This is one simulated visitor. It's good at finding confusion and bad at proving there is none. It doesn't replace real people or an accessibility audit.
