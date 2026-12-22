# /grandma

**Grandma tries to use your app.** She has blurry eyes, shaky hands and a limited amount of patience. You get a video of it, a grade, and the fixes.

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

## Why it isn't just Claude doing an accent

Ask an AI to "act like a non-technical user" and it still reads your code, clicks by selector and never gets tired. Grandma can't, because her browser won't let her.

![What you see, next to what Grandma sees](assets/eyes.png)

- **She sees only a blurry picture.** She gets no HTML, labels or addresses. If your text is small and gray, it's a smudge. She can lean in and squint, but it costs her.
- **She points with shaky hands.** Every tap lands a few pixels off, so tiny buttons get missed.
- **Her patience runs out.** A button that does nothing costs more than three times as much as one that works. At zero, she goes to make tea.
- **She has never seen your code.** A fresh agent plays her, and she isn't told what success looks like.
- **She can be wrong.** If she thinks she ordered the tickets but didn't, you'll know. That's a D.

You see what she couldn't: which element she hit, how big it was, and which line of code to change.

## What you get

Everything lands in `.grandma/run-1/`, which git ignores:

- `replay.html`: the replay, what tripped her up, and every step. One file, works offline.
- `replay.mp4`: for the team chat.
- `card.png`: the grade and her best line, ready to share.

| Grade | What happened |
|---|---|
| **A, B, C** | She made it, with plenty, some or little patience left |
| **D** | She did it and your app never told her, or she only thinks she did it |
| **F** | She gave up |

## Good to know

- **She presses real buttons.** She only visits apps on your own computer unless you say otherwise. Use test data and test payments.
- **Reports contain screenshots.** Passwords are masked, but check the rest before sharing.
- **She isn't a study.** This is one simulated visitor. She's good at finding confusion and can't prove there is none. She doesn't replace real people or an accessibility audit.
- **Websites and web apps only.** Try `/grandma localhost:3000 on a phone` for a phone-sized screen.
- **The joke is on the app, never on her.** She ran a bakery for thirty years. If she's lost, it's your sign that's wrong.

## Contributing

Did she say something good about your app? Post the card in an issue. Bug fixes are welcome too:

```bash
node --test test/*.test.mjs
```

MIT license.
