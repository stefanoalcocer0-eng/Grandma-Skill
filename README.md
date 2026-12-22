# /grandma

**Grandma tries to use your app.** She has blurry eyes, shaky hands and a limited amount of patience. You get a video of it, a grade, and the fixes. Then she teaches Claude not to do it again. Now her family comes too.

![Grandma looking for birthday photos in a confusing photo app](assets/demo.gif)

*A real, unscripted run on a demo app. Claude plays her, and every line is hers.*

## Install

```bash
npx skills add stefanoalcocer0-eng/Grandma-Skill
```

Then, in Claude Code:

```
/grandma localhost:3000 order two tickets for Saturday
```

<details>
<summary>Install as a Claude Code plugin instead</summary>

```
/plugin marketplace add stefanoalcocer0-eng/Grandma-Skill
/plugin install grandma@grandma-skill
```

The command is then `/grandma:grandma`.
</details>

You need Node 18 or newer. If you don't have a browser she can use, the skill offers a one-time download. With ffmpeg installed you get an MP4, and without it a WebM.

## Then fix it and invite her back

Same Grandma, same errand, clearer app:

| | Before | After |
|---|---|---|
| | ![Grade B](assets/card-before.png) | ![Grade A](assets/card-after.png) |
| Steps | 9 | 3 |
| Patience left | 67% | 94% |

> "It wants a slug. I spent thirty years keeping those off my lettuce."

Both apps are in [`demo/`](demo), and both full reports are in [`demo/visits/`](demo/visits). Download one and open it to press play.

## Bring the whole family

```
/grandma localhost:3000 get two tickets for Saturday, whole family
```

![Grandma got a B, the teen a C, and Dad an F](assets/family.png)

They visit at the same time, on the same errand. The browser gives each of them a different problem:

| | What the browser does | What they're good at finding |
|---|---|---|
| **Grandma** | Blurs the picture and shakes her hands | Unclear words, small or pale text, icons without labels |
| **The teen** | Turns long text into gray scribbles until they stop to read it. Slow pages and dead buttons cost more | Walls of text, slow loading, anything that needs explaining |
| **Dad** | Gives him one thumb, so the top of the screen is a stretch. The baby interrupts, and the page reloads | Lost forms, hard-to-reach buttons, too much typing |

This is a real run on a [small cinema app](demo/cinema/index.html) we built with typical problems in it. The Continue button stumped all three. Only Dad found out that the app forgets everything when the page reloads. He started over twice, then gave up. The full visits are in [`demo/visits/family/`](demo/visits/family).

Want just one of them? Add "as the teen" or "as Dad".

## She teaches Claude

After each visit, what confused her becomes a short rule in `GRANDMA.md`, with her own words as the reason:

> **Put a word next to every icon**
> "Down the side there are little smudges. This one could be a cake box."
> *Tripped her up once. Proven: we fixed it and she got through.*

Say yes when the skill offers, and Claude checks its work against her rules whenever it builds a page, even when you don't type `/grandma`.

![The same request without and with her lessons](assets/lessons.png)

We asked Claude to add two pages and a stat card to the demo app, three times without her lessons (left) and three times with them (right):

| | Without | With |
|---|---|---|
| Sidebar icons have words | 0 of 3 | 3 of 3 |
| The new card does something when pressed | 0 of 3 | 3 of 3 |

It's a small test on our own demo. It helps most in an app that already has bad habits, because Claude copies what's there. On brand-new pages, an earlier version of the file made little difference.

- Rules get stronger when they trip her up again, and are marked as proven when a fix works.
- Edit or delete any rule. Your changes are kept.
- The file stays in your project. Commit it to share it with your team.
- Grandma never sees it. Someone who remembers your app can't get lost in it.

## Show off what she said

After a visit, the skill offers a badge for your README:

| Badge | What happened |
|---|---|
| ![Grandma approved: A](assets/badges/a.svg) | Easy |
| ![Grandma approved: B](assets/badges/b.svg) | A few wrong turns |
| ![Grandma got there in the end](assets/badges/c.svg) | Hard work |
| ![Grandma did it by accident](assets/badges/d-accident.svg) | Your app never told her it worked |
| ![Grandma thinks it worked](assets/badges/d-thinks.svg) | It didn't |
| ![Grandma went to make tea](assets/badges/f.svg) | She gave up |

Clicking it opens a page with her errand, her grade and everything she said. [Here's one from the demo app](demo/grandma/README.md). You choose whether the replay is on it, because that shows your screens.

You can't buy approval, but you do run the test yourself. That's why the page shows the whole visit and its date, not just the grade.

## Why it isn't just Claude doing an accent

Ask an AI to "act like a non-technical user" and it still reads your code, clicks by selector and never gets tired. Grandma can't, because her browser won't let her.

![What you see, next to what Grandma sees](assets/eyes.png)

- **She sees only a blurry picture.** She gets no HTML, labels or addresses. If your text is small and gray, it's a smudge. She can lean in and squint, but it costs her.
- **She points with shaky hands.** Every tap lands a few pixels off, so tiny buttons get missed. She can drag too, so drawing apps and sliders count.
- **Her patience runs out.** A button that does nothing costs more than three times as much as one that works. At zero, she goes to make tea. A button that only lights up doesn't count as working.
- **She has never seen your code.** A fresh agent plays her, and she isn't told what success looks like.
- **She can be wrong.** If she thinks she ordered the tickets but didn't, you'll know. That's a D.

You see what she couldn't: which element she hit, how big it was, and which line of code to change.

## What you get

Everything lands in `.grandma/run-1/`, which git ignores:

- `replay.html`: the replay, what tripped her up, and every step. One file, works offline.
- `replay.mp4`: for the team chat.
- `card.png`: the grade and her best line, ready to share. A family visit adds one picture with everyone on it.

| Grade | What happened |
|---|---|
| **A, B, C** | She made it, with plenty, some or little patience left |
| **D** | She did it and your app never told her, or she only thinks she did it |
| **F** | She gave up |

## Good to know

- **She presses real buttons.** She only visits apps on your own computer unless you say otherwise. Use test data and test payments.
- **Reports contain screenshots.** Passwords are masked, but check the rest before sharing. `GRANDMA.md` contains her quotes, so check that before you commit it too.
- **They aren't a study.** These are simulated visitors, and the teen and Dad are only sketches of one kind of person. They're good at finding confusion and can't prove there is none. They don't replace real people or an accessibility audit.
- **Some sites won't let her in.** Many big sites turn away automated browsers. She'll say so and leave, without a grade.
- **Websites and web apps only.** Try `/grandma localhost:3000 on a phone` for a phone-sized screen.
- **The joke is on the app, never on them.** She ran a bakery for thirty years. If she's lost, it's your sign that's wrong.

## Contributing

Did she say something good about your app? Post the card in an issue. Bug fixes are welcome too:

```bash
node --test test/*.test.mjs
```

MIT license.
