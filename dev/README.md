# Cellitaire — developer notes

The game the student plays is `../cellitaire.html` (one self-contained offline file).
It is **generated** — don't edit it by hand. Edit the sources here and rebuild.

```
python3 dev/build.py
```

## Files
- `template.html` — the game (HTML/CSS/JS). Questions are injected at `/*__QUESTIONS__*/[]`.
- `questions/*.json` — the question bank. Every `*.json` file in this folder is included.
- `build.py` — validates every question, then writes `../cellitaire.html`. It refuses to build if anything is invalid.

## Question format
Every question: `id` (unique, never reuse — progress is tracked by id), `type`, `topic`, `level` (1 warm-up, 2 core, 3 stretch), `prompt`, `explanation`. Optional `enabled: false` hides it.

| type | extra fields |
|---|---|
| `mc` | `choices` (4 distinct), `key` (0–3) |
| `riddle` | same as mc; `prompt` is 3 clues separated by `\n`, easiest last |
| `tf` | `answer`: `true` = fact, `false` = myth |
| `order` | `steps`: 3–6 strings **in the correct order** (game shuffles) |
| `spot` | `cell`: `animal`/`plant`; `target`: nucleus, nucleolus, rough-er, smooth-er, golgi, mitochondrion, membrane, ribosome, vesicle, lysosome (animal only), wall / chloroplast / vacuole (plant only) |

Topics that match a Cell Atlas page (see `ATLAS` in the template) unlock that page; other topic names still work, they just have no Atlas page.

## Previewing a question
Open the game, then in the browser console: `cellitairePreview('mito-11')`. `cellitaireSelfTest()` runs the card-rule and bank checks.

## Deploying to cellitaire.com
`build.py` also writes `site/index.html`. Only the `site/` folder is deployed (never `dev/`).

```
python3 dev/build.py
npx wrangler deploy
```
