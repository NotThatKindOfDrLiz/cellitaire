# ChemSweeper 🧪

**Think before you react.** Classic Minesweeper with a little chemistry: the sister game to
[Cellitaire](../README.md). Free, open source, ad-free, no accounts, no data collected.

Status: **0.1.0 preview**. See [docs/release-readiness.md](docs/release-readiness.md).

## Quick start (developers)

Requirements: Node 22+, Python 3 (only for the static file server).

```sh
cd chemsweeper
npm install            # dev-only: Playwright + axe for end-to-end tests
npm test               # unit + content tests (node --test, no dependencies)
npm run build          # validate content, then copy the app to ../extracredit/public/chemsweeper/
npm run serve          # http://127.0.0.1:8766/chemsweeper/
npm run e2e            # Playwright: Chrome, Safari, Android & iPhone emulation, axe scans
```

The app is plain ES modules with **no runtime dependencies and no bundler**. Open the served
URL; edit files under `src/`, `styles/` or `content/` and run `npm run build` again.

Developer console hooks: `chemsweeperDev.preview('mol-010')` opens any question;
`chemsweeperDev.game` / `.save` show state.

## Deploying

ChemSweeper is served at **extracredit.games/chemsweeper/** by the `extracredit` Cloudflare Worker
(static assets from `../extracredit/public`). Cellitaire stays on cellitaire.com with its own Worker.

```sh
cd chemsweeper && npm run build      # validates content, copies the app to ../extracredit/public/chemsweeper/
cd ../extracredit && npx wrangler deploy
```

Rollback: `npx wrangler deployments list`, then `npx wrangler rollback <version-id>` (from `extracredit/`).
Cloudflare serves assets with revalidation, so a new deploy reaches players on their next load.

## Architecture

Read [docs/architecture.md](docs/architecture.md) (module contracts) and
[docs/adr-001-foundations.md](docs/adr-001-foundations.md) (why things are the way they are).

```
src/engine     Minesweeper rules (pure reducer, seeded RNG)        ← no DOM, no storage, no chemistry
src/solver     deductive solver + no-guess generator (+ Web Worker)
src/chem       formula/equation parsing, balancing, numbers, calculator, notation rendering
src/learning   spaced repetition, mastery, selection, rewards, answer checking, templates  ← game-agnostic
src/persistence  save schema, validation, migrations, export/import, localStorage adapter
src/meta       achievements, instrument descriptions, teacher share links
src/ui         DOM: board, question dialog, notebook, periodic table, settings, app wiring
content/       curriculum, questions, notebook pages, references, PubChem element data
scripts/       validate-content (+ audit), build, build-elements, build-sprites, build-images
```

### The no-guess solver
`src/solver/solver.js` deduces safe tiles and hazards **from the player's view only**, using:
single-clue rules, subset rules between overlapping clues, the global hazard count, and a
bounded exhaustive search over frontier groups (≤ 24 unknown tiles, step-capped; larger groups are
checked in local windows). `canSolve()` simulates a player from the first click; a board is labelled
no-guess only if it reaches a full win. Generation retries and locally repairs layouts within an
attempt cap and a time budget, runs in a Web Worker, and never relabels an unproven board.
Measured: 100% success for all three presets; Advanced p95 ≈ 30 ms.

### The learning engine
Leitner boxes counted in questions answered (`intervals: [2, 5, 12, 30, 70, 150]`), with day gates for
the top boxes (1, 3 and 7 days) so mastery needs recall after a real gap. A correct answer straight
after seeing the explanation only moves an item from box 0 to 1. Wrong answers earn nothing and lose nothing,
and questions have no skip button (owner decision): students answer, guessing if unsure, and see the explanation.
Generated variants share one record per template, so mastery generalises across variants. All tunable
numbers live in `src/learning/config.js`.

## Documentation
- [Content contributor guide](docs/content-guide.md) — writing and validating questions
- [Educator guide](docs/educator-guide.md) — coverage, share links, what mastery means
- [Student guide](docs/student-guide.md)
- [Privacy](docs/privacy.md) · [Licensing and attribution](docs/licensing.md)
- [Question bank audit](docs/content-audit.md) (generated) · [Items for teacher review](docs/teacher-review-list.md)

## Contributing
Bug reports, question corrections and ideas: GitHub issues (templates provided). Keep pull requests
small; run `npm test && npm run build && npm run e2e` before opening one. Never mark content as
reviewed by a scientist or educator unless that person actually reviewed it (record it in
`content/reviews.json`).

## License
CC BY-NC-SA 4.0, same as Cellitaire. See [docs/licensing.md](docs/licensing.md).
