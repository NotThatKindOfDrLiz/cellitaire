# Cellitaire 🧫

**Solitaire meets cell biology.** Play classic Klondike solitaire on a cell-shaped board. Every few moves, a quick cell-biology question pops up, so studying feels more like a break than homework.

▶️ **Play it at [cellitaire.com](https://cellitaire.com)**

A mom made Cellitaire for her daughter, a high school student studying cell biology. It's written for early high school (pre-IB or honors level, below AP).

## Features
- Organelles as the foundations, and organelle face cards: King = nucleus, Queen = mitochondrion, Jack = ribosome
- 198 questions across 11 topics, in five formats: multiple choice, riddles, myth-or-fact, put-it-in-order and spot-it-on-the-diagram
- Smart review that brings back missed questions until they stick
- A Cell Atlas that unlocks as you learn, plus Hint and Microscope helpers
- Auto-finish and a 3-question bonus round at the end of a won game

## Sister game: ChemSweeper (preview)
Minesweeper with a little chemistry, for Grade 10 chemistry. Source and docs in [`chemsweeper/`](chemsweeper/README.md); it is served at [extracredit.games/chemsweeper](https://extracredit.games/chemsweeper/) (the `extracredit/` folder holds that site).

## Promises
No ads. No paywall. No personal data, no cookies (we only look at how many times pages are visited, from Cloudflare’s own counts). The game is a single offline HTML file. Your progress stays in your own browser (localStorage) and is never sent anywhere.

## Running it yourself
Download [`cellitaire.html`](cellitaire.html) and open it in a browser. That's it.

## Developing
The source is in [`dev/`](dev/). Edit `dev/template.html` or the question files in `dev/questions/`, then rebuild:

```
python3 dev/build.py
```

The build validates every question before writing `cellitaire.html` and `site/index.html`. See [`dev/README.md`](dev/README.md) for the question format and the debugging hooks.

Deploying (Cloudflare Workers static assets): `npx wrangler deploy`

## Bugs, ideas and wrong answers
Found a bug, a question that looks wrong, or have an idea? [Open an issue](../../issues/new/choose). There are templates for bug reports, question-bank fixes and feature requests.

The questions were written and checked with AI help. If something disagrees with your teacher or textbook, go with them, and please report it so it can be fixed.

## License
Cellitaire is licensed under [Creative Commons Attribution-NonCommercial-ShareAlike 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) (CC BY-NC-SA 4.0). You may share and adapt it for **non-commercial** purposes, as long as you give credit and release your version under the same license. You may not sell it, put it behind a paywall or monetize it. See [LICENSE](LICENSE).
