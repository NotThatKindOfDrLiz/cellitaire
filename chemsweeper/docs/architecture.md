# ChemSweeper architecture and module contracts

This is the contract every workstream builds against. If you need to change an
interface here, change this file in the same commit.

## Ground rules

- Plain JavaScript ES modules (ES2022). **No runtime dependencies.** No bundler: the
  browser loads `src/**/*.js` directly. Dev-only tools: Node 22 (`node --test`) and
  Playwright for end-to-end tests.
- Every module under `src/engine`, `src/solver`, `src/chem`, `src/learning` and
  `src/persistence` is **pure**. It must not touch `document`, `window`, `localStorage`,
  `fetch`, `Date.now()` or `Math.random()`. Time and randomness are passed in as
  arguments. These modules run in Node tests unchanged.
- Only `src/ui/**` touches the DOM. Only `src/persistence/storage-browser.js` touches
  `localStorage`.
- State objects are plain JSON-serialisable data (no classes, Maps, Sets or typed arrays
  inside saved state), so they can be saved, exported and diffed.
- Never use `innerHTML` with content text. Build DOM nodes with `textContent`. Chemical
  notation is rendered by `src/chem/notation.js` into DOM nodes.
- Never evaluate strings as code (`eval`, `new Function`).
- File names are kebab-case. Exports are named (no default exports).
- Tests live in `tests/unit/<module>.test.js` and use `node:test` + `node:assert/strict`.

## Directory map

```
chemsweeper/
  index.html                 app shell (served at /chemsweeper/)
  styles/                    CSS (tokens.css, retro.css, ...)
  src/
    engine/rng.js            seeded PRNG
    engine/game.js           Minesweeper rules: state + reducer
    solver/solver.js         deductive solver (player-visible information only)
    solver/generate.js       classic + no-guess layout generation
    solver/worker.js         Web Worker wrapper around generate.js
    chem/formula.js          formula parsing, element counts, molar mass
    chem/equation.js         equation parsing, balance checking, balancing
    chem/numeric.js          number parsing, sig figs, tolerance checking
    chem/calc.js             safe calculator expression evaluator
    chem/notation.js         markup -> accessible DOM / plain speech text
    learning/config.js       ALL tunable numbers (intervals, rewards, frequencies)
    learning/scheduler.js    spaced repetition records
    learning/mastery.js      stage + objective/topic/module mastery estimates
    learning/select.js       question selection
    learning/check.js        answer checking for every question type
    learning/rewards.js      energy rewards with anti-farming rules
    learning/templates.js    parameterised question generators
    persistence/schema.js    save-file shape, defaults, migrations, validation
    persistence/storage-browser.js   localStorage adapter (only file that touches it)
    persistence/transfer.js  export / import
    ui/...                   DOM code
  content/
    curriculum.json          modules -> topics -> objectives
    questions/*.json         question bank (one file per module)
    notebook/*.json          Lab Notebook pages (one per module)
    references.json          source list (questions cite ids from here)
    elements.json            generated from PubChem by scripts/build-elements.js
  scripts/                   validate-content.js, audit.js, build.js, build-elements.js
  tests/unit, tests/content, tests/e2e
```

## 1. RNG — `src/engine/rng.js`

```js
export function createRng(seed)   // seed: uint32. Returns { next(): float in [0,1), int(n): 0..n-1, shuffle(arr): new array, state(): uint32 }
export function rngFromState(s)   // resume from rng.state()
export function hashSeed(string)  // stable uint32 from a string (for shareable seeds)
```
Algorithm: mulberry32. Same seed → same sequence on every platform.

## 2. Game engine — `src/engine/game.js`

Cells are indexed `i = y * width + x`.

```js
export const DIFFICULTIES = {
  introductory: { width: 9,  height: 9,  hazards: 10 },
  intermediate: { width: 16, height: 16, hazards: 40 },
  advanced:     { width: 30, height: 16, hazards: 99 },
};
export const LIMITS = { minSize: 5, maxWidth: 30, maxHeight: 24, minHazards: 1 /* max = cells - 9 */ };

export function validateConfig({ width, height, hazards }) // -> { ok: true, config } | { ok: false, error: 'human readable' }
export function newGame({ width, height, hazards, seed, noGuess = false }) // -> state (status 'ready', no hazards placed yet)
export function applyLayout(state, { hazards: number[], firstIndex, verified }) // place a pre-generated layout (used for no-guess); -> state
export function reduce(state, action) // -> { state, events } ; never mutates the input state
export function playerView(state) // -> { width, height, hazardCount, flagsPlaced, status, cells: Array<{ i, state: 'hidden'|'flagged'|'revealed', count?: 0..8, hazard?: true, exploded?: true, wrongFlag?: true }> }
export function neighbors(index, width, height) // -> number[]
```

State shape (all plain data):
```js
{
  v: 1, width, height, hazardCount, seed, noGuess, verified /* true only if solver proved it */,
  status: 'ready' | 'playing' | 'won' | 'lost',
  hazards: number[] | null,     // sorted hazard indices; null until first reveal
  cells: string,                // one char per cell: 'h' hidden, 'f' flagged, 'r' revealed
  firstIndex: number | null,
  explodedIndex: number | null,
  shieldArmed: boolean,         // containment shield (assisted mode) — absorbs one hazard reveal
  assisted: boolean,            // true once any assistance was used this game
  moves: number,
}
```
Hidden hazard positions must never be exposed by `playerView` while status is
`ready`/`playing`. Hazards are shown in the view only once status is `won`/`lost`.

Actions:
```js
{ type: 'reveal', index }        // first reveal places hazards (classic) if none placed
{ type: 'flag', index }          // toggles hidden <-> flagged; no effect on revealed
{ type: 'chord', index }         // on a revealed number whose adjacent flags == count: reveal other hidden neighbours
{ type: 'restart' }              // same layout, everything hidden again, status 'playing' if hazards placed
{ type: 'assist', kind: 'probe', index }  // marks assisted; event tells the UI whether the tile is a hazard (UI flags it)
{ type: 'assist', kind: 'reveal-safe', index } // reveal a tile the solver proved safe; marks assisted
{ type: 'assist', kind: 'shield' }        // arms the shield; marks assisted
```
Events (array, in order): `{ type: 'revealed', indices: number[] }`, `{ type: 'flagged', index, on }`,
`{ type: 'won' }`, `{ type: 'lost', index }`, `{ type: 'shielded', index }` (shield absorbed a hazard;
the tile becomes flagged), `{ type: 'probe', index, hazard: boolean }`, `{ type: 'noop', reason }`.

Rules:
- **First click (classic):** hazards are placed so the first index **and its neighbours** are
  hazard-free when `cells - 9 >= hazards`; otherwise only the first index is guaranteed safe.
  Placement uses `createRng(seed)` so it is reproducible.
- Revealing a 0 flood-fills (iteratively, no recursion) through zeros and reveals their borders.
  Flagged cells are never auto-revealed.
- Win when every non-hazard cell is revealed. Flags are not required. On win, all hazards are
  auto-flagged in the state.
- Any action after `won`/`lost` returns `noop` (except `restart`).
- `applyLayout` sets status `'playing'` (nothing revealed yet; the UI then dispatches `reveal` at `firstIndex`).
- `restart` resets cells, `explodedIndex`, `moves` and `shieldArmed`; `assisted` stays sticky for the layout.
- `assist reveal-safe` runs `deduce(playerView(state))` (flags untrusted) and returns
  `{ type: 'noop', reason: 'not-proven-safe' }` unless the tile is proven safe; a wrong flag on a
  proven-safe tile is lifted and the tile revealed. `probe` needs status `'playing'`.
- Noop reasons: `game-over`, `out-of-bounds`, `already-revealed`, `flagged`, `not-started`,
  `not-revealed`, `flags-do-not-match`, `nothing-to-reveal`, `already-armed`, `not-proven-safe`,
  `unknown-action`, `unknown-assist`.
- Extra export: `placeHazards({ width, height, hazards, firstIndex, rng })` — the classic placement,
  shared with `generate.js` so classic layouts are identical in both.

## 3. Solver and generation — `src/solver/`

The solver only ever receives the **player view** (`playerView(state)` or an equivalent
array), plus the total hazard count. It never sees `state.hazards`.

```js
// solver.js
export function deduce(view, { totalHazards, techniques = ['single','subset','global','exhaustive'] })
// -> { safe: number[], hazards: number[], reasons: Array<{ index, verdict: 'safe'|'hazard', technique, from: number[] /* clue cells used */, text: string /* plain English */ }> }
// Returns the deductions available from the current view (does not loop to completion).

// Extra option: trustFlags (default false). By default flagged tiles are NOT trusted (a player's
// flag may be wrong), so every reason is guaranteed correct; `safe` may then contain a flagged tile
// (the flag is wrong — its text says so) and `hazards` may contain flagged tiles (flag confirmed).
// Deductions are chained to a fixpoint: a reason may rely on hazards/safe tiles proven by earlier
// reasons in the list. With trustFlags: true, flags are treated as certain hazards (use only when
// the flags were themselves proven, e.g. inside canSolve, or label the hint "if your flags are right").

export function canSolve({ width, height, hazards /* indices */, firstIndex, techniques })
// -> also returns `revealed` (tiles revealed so far); `lostAt` is set only if deduce were unsound (bug guard).
// Simulates a player: reveal firstIndex, repeatedly deduce + apply, using the hazard list only to
// compute what the game would display after each reveal. -> { solved: boolean, steps: number, stuckAt?: view }
```
Techniques:
- `single`: a clue whose remaining hidden neighbours all must be hazards / all must be safe.
- `subset`: for clue sets A ⊆ B, B \ A contains exactly (nB - nA) hazards → all-hazard or all-safe.
- `global`: use the remaining total hazard count when the frontier is fully determined.
- `exhaustive`: enumerate consistent assignments for frontier components up to a bounded size
  (≤ 24 unknowns per component; otherwise skip) and take cells that are safe/hazard in every one.
  Must be bounded — never exponential beyond the cap. Implementation detail: each enumeration also has
  a node cap (250k); components over 24 cells are not skipped outright but checked through local
  windows of ≤ 24 cells (a subset of the clues, so anything certain there is certain overall;
  20k-node cap per window).

Reason text examples (shown by the Spectrometer):
"This 2 already touches two marked hazards, so its other hidden neighbours are safe."
"This 1 has only one hidden neighbour left, so that tile must be a hazard."

```js
// generate.js
export function generateLayout({ width, height, hazards, firstIndex, seed, noGuess, maxAttempts = 200, timeBudgetMs = 1500, now })
// now: function returning ms (injected; worker passes performance.now).
// -> { ok: true, hazards: number[], verified: boolean, attempts } | { ok: false, reason: 'budget'|'impossible', attempts }
// attempts = number of canSolve checks (fresh layouts + repaired variants); reason 'budget' covers both the
// time budget and maxAttempts. Optional `techniques` is passed to canSolve. Without `now`, only maxAttempts bounds work.
// No-guess strategy: fresh layout k uses seed attemptSeed(seed, k) (k = 0 is the base seed); when stuck, up to
// REPAIRS_PER_LAYOUT (10) single-hazard moves in/out of the stuck frontier are re-checked from scratch.
// Classic: verified=false, single attempt. No-guess: retries with derived seeds until canSolve() → verified=true.
// Never returns ok:true with verified:false when noGuess was requested.
```
`worker.js` listens for `{ id, params }` and posts `{ id, result }`. The UI may cancel by
terminating the worker.

## 4. Chemistry — `src/chem/`

Content markup (used in question/notebook text): chemistry goes inside `[[ ]]`.
`[[H2O]]`, `[[SO4^2-]]`, `[[Fe^3+]]`, `[[2H2(g) + O2(g) -> 2H2O(l)]]`, `[[N2 + 3H2 <=> 2NH3]]`,
`[[^{35}_{17}Cl]]` (isotope). Outside `[[ ]]`: `^{...}` superscript, `_{...}` subscript
(e.g. `6.022 × 10^{23} mol^{-1}`). Plain text otherwise.

```js
// formula.js
export function parseFormula(text) // 'Ca(OH)2', 'CuSO4·5H2O', 'SO4^2-', 'Fe^3+', 'e^-' -> { ok: true, elements: { Ca:1, O:2, H:2 }, charge: 0 } | { ok: false, error }
// Case-sensitive: 'Co' is cobalt, 'CO' is carbon + oxygen, 'co' is an error. Unknown symbols are errors.
export function molarMass(text, masses) // masses: { H: 1.0, ... } -> number (throws on unknown element)
export const SYMBOLS // Set of the 118 element symbols
export function formulasEqual(a, b) // same elements, counts and charge

// equation.js
export function parseEquation(text) // 'Fe + O2 -> Fe2O3' (also '→', '<=>', '⇌', state symbols (s)(l)(g)(aq)) -> { ok, reactants: [{ formula, coefficient|null, state }], products: [...], reversible } | { ok:false, error }
export function checkBalance(eq, coefficients) // coefficients: integers for reactants then products
// -> { balanced, lowestTerms, atoms: { Fe: { left, right }, ... }, charge: { left, right }, problems: string[] /* plain English */ }
export function balance(eq) // -> smallest whole-number coefficients, or null if impossible/ambiguous

// numeric.js
export function parseNumber(text) // '1.00', '-3', '6.02e23', '6.02 x 10^23', '6.02×10^23', '6.02*10^23', '1 000' -> { ok, value, sigFigs, text } | { ok:false, error }
export function countSigFigs(text)
export function checkNumeric(inputText, { answer, tolerance /* { rel } or { abs } */, sigFigs /* optional { n, mode: 'require'|'advise' } */ })
// -> { correct, value, closeness: 'exact'|'within'|'off', sigFigNote?: string, error?: string }

// calc.js
export function evaluate(expr) // shunting-yard; + - * / ^ ( ), unary -, e-notation, ×/x for multiply, functions log, ln, sqrt; constant pi -> { ok, value } | { ok:false, error }

// notation.js  (only chem module allowed to use `document`, and only via the doc passed in)
export function tokenize(markup) // -> [{ kind: 'text'|'sup'|'sub'|'chem', ... }]  (pure; tested in Node)
export function render(markup, doc = document) // -> DocumentFragment using <sub>/<sup> and <span class="chem">; arrows as text with aria-label
export function speak(markup) // -> plain text for screen readers: 'H 2 O', 'S O 4 two minus', 'yields', 'is in equilibrium with'
```

Additions made while implementing (all backwards compatible):
- `parseFormula` also returns `electron: true` for `e^-` (elements `{}`, charge −1).
- `parseEquation` species also carry `elements` and `charge` (the parsed formula).
- `checkBalance(eq, coefficients)` accepts an equation string or a parsed equation; if `coefficients` is
  omitted the written coefficients are used (missing = 1). `lowestTerms` is not reported in `problems`.
- `parseNumber` also returns `sigFigsMax` (`'1200'` → sigFigs 2, sigFigsMax 4; a required n in that range is accepted).
- `checkNumeric` may also return `hint` (power-of-ten slip, sign slip).
- `numeric.js` exports `formatNumber(value, n)` → display string to n s.f., using `× 10^{k}` markup for very large/small values.
- `notation.js` exports `tokenizeChem(source)`: the parts of a `chem` token
  (`element|sub|sup|coef|arrow|plus|dot|state|isotope|text`); `chem` tokens are `{ kind: 'chem', source, parts }`.

## 5. Learning engine — `src/learning/`

Content-agnostic: it knows question ids, objective ids, topic and module ids, levels and types.
It must not import anything Minesweeper-specific.

```js
// config.js — the ONLY place for tunable numbers
export const LEARNING = {
  intervals: [2, 5, 12, 30, 70, 150],          // in questions answered (like Cellitaire)
  minDaysForBox: { 3: 1, 4: 3, 5: 7 },          // reaching box n also needs this many days since last success
  masteredBox: 4,
  recentWindow: 8,
  skipDelay: 5,               // skipped item returns after this many ticks
  needsReviewFromBox: 2,      // a miss at/after this box is a lapse
  unseenShare: 0.7,           // select: chance to prefer unseen over due
  preferTypeShare: 0.6,       // select: chance to honour preferTypes
};
export const FREQUENCY = {  // when to offer a question during play
  classic:  null,
  casual:   { everyRevealBatches: 6 },
  balanced: { everyRevealBatches: 3 },
  study:    { everyRevealBatches: 1 },
};
export const REWARDS = {
  correct: { 1: 5, 2: 5, 3: 8, 4: 8 },   // kJ by level
  retrievedAfterMiss: 10,                // correct on an item previously missed, after its interval
  incorrect: 0, skip: 0,
  maxBalance: 999,
  farmCooldown: 20,                      // the same item earns nothing if rewarded within this many questions
  masteredLevel1Reward: 1,               // mastered level-1 items still give a token amount
};
export const COSTS = { spectrometer: 10, probe: 15, shield: 25, catalyst: 0 };
```
"Reveal batch" = one player action that revealed ≥ 1 new tile. Questions are offered at a
natural pause: after the action resolves, never while a flood-fill animation runs, never twice in a row
without at least one more action.

```js
// scheduler.js — one record per item key (question id, or template id for generated questions)
export function emptyRecord() // { box: 0, due: 0, right: 0, wrong: 0, lapses: 0, seen: 0, lastTick: null, lastDay: null, lastCorrectDay: null, lastResult: null /* 'right'|'wrong' */, lastRewardTick: null }
// lastDay = day of the last answer; lastCorrectDay = day of the last correct answer (used by minDaysForBox).
// lapses = wrong answers given while at box >= needsReviewFromBox. lastRewardTick is set by rewards.markRewarded.
export function recordAnswer(rec, { correct, tick, day, afterExplanation }) // -> new record
// afterExplanation: true when this item was answered wrong earlier in the same session and is shown again soon:
//   a correct answer then moves box 0 -> 1 only, never further.
// Box only advances past n if minDaysForBox[n] days have passed since the last correct answer; otherwise it stays and due is pushed out.
export function recordSkip(rec, { tick }) // due = tick + LEARNING.skipDelay, nothing else changes
export function isDue(rec, tick)

// mastery.js
export function stage(rec, tick?) // 'new' | 'seen' | 'recognising' | 'developing' | 'retrieving' | 'mastered' | 'needs-review' (rules in mastery.js; tick enables the "due and lapsed" check)
export function itemMastery(rec) // -> 0..1 (box / masteredBox, capped)
export function objectiveMastery(records, itemKeysForObjective) // -> 0..1
export function summarise(records, curriculum, bank, { tick }?) // -> { modules: { [id]: { title, ...counts, topics: { [id]: { title, ...counts, objectives: { [id]: { title, ...counts, keys } } } } } }, overall: counts }
// counts = { total, encountered, practised, mastered, mastery, dueCount, needsReview }

// select.js
export function selectQuestion({ pool, records, tick, recent, rng, preferTypes }) // pool: items { key, id, objective, topic, module, level, type }; recent: item keys, oldest first; -> item | null
// Priority: (1) missed & due, (2) mix of unseen (70%) and due, (3) lowest box, avoiding `recent`,
// and avoiding the same objective twice in a row when another is available (interleaving).
export function buildPool(bank, templates, { modules, topics, levels, types }) // excludes review 'draft'/'retired'; templates should declare `type`

// check.js
export function checkAnswer(question, response) // -> { correct, detail: {...per type...}, feedback: string[] }
// Types: 'mc' (response: index), 'multi' (indices), 'tf' (boolean), 'numeric' (string), 'balance' (integers), 'order' (indices).

// rewards.js
export function rewardFor({ question, rec, prevRec, correct, tick, skipped?, afterExplanation?, balance? }) // -> { kJ, reason }   uses REWARDS only
export function markRewarded(rec, tick) // -> record with lastRewardTick = tick (call when kJ > 0)
export function addEnergy(balance, kJ) // clamped 0..maxBalance
export function spendEnergy(balance, cost) // -> { ok, balance }

// templates.js — parameterised generators
export const TEMPLATES // [{ id, module, topic, objective, level, generate(rng, masses) -> question (same schema as content, id = `${templateId}#${variant}`) }]
// rng: anything with int(n) (createRng). masses defaults to SCHOOL_AR (also exported, with AVOGADRO, COMPOUNDS, NUCLIDES).
// Generated questions also carry `template: templateId`. Constants in `given` use markup keys, e.g. { "N_{A}": 6.022e23 }.
```
checkAnswer notes: `order` responses are indices into `question.steps` in the order the student placed them
(correct iff response[i] === i). `balance` responses may be numbers or numeric strings; `lowestTerms` defaults to
true unless set to `false`. For `numeric`, a trailing copy of `question.units` typed by the student is ignored.
Feedback strings may contain markup; render them with `notation.render`. The UI shows `question.explanation` separately.

## 6. Persistence — `src/persistence/`

One localStorage key: `chemsweeper.save`. Value: JSON of
```js
{
  schema: 1,
  settings: { frequency, chemLevels: [1,2,3,4], modules: [...], board: 'introductory'|'intermediate'|'advanced'|'custom', custom: {width,height,hazards},
              noGuess: true, assisted: false, timer: true, sound: false, reducedMotion: 'system'|'on'|'off', theme: 'system'|'light'|'dark', input: 'reveal'|'flag' },
  learning: { tick: 0, records: { [itemKey]: record }, energy: 0, answered: 0, correct: 0 },
  game: <engine state> | null, gameMeta: { elapsedMs, questionsThisGame, energyEarnedThisGame },
  discoveries: { [id]: true }, achievements: { [id]: dayNumber },
  stats: { gamesWon: { [difficulty]: { assisted, unassisted } }, gamesLost: n, bestTimes: { [difficulty]: ms } },
}
```
```js
export const SCHEMA_VERSION = 1
export function defaults()
export function migrate(raw) // -> { ok, data, notes: string[] } — accepts older schemas, rejects newer/unknown safely
export function validate(data) // -> { data, notes } strict shape check; drops unknown keys; clamps numbers; never throws
export function validateGame(state) // -> cleaned engine state | null (structural check only)
// storage-browser.js
export function loadSave() // -> data (defaults on missing/corrupt; corrupt original kept under 'chemsweeper.save.corrupt')
export function loadSaveReport() // -> { data, notes, corrupt }
export function writeSave(data) // validates, then writes; -> boolean
export function clearSave() // -> boolean
export function storageAvailable() // false in private mode / disabled storage
export function createStorage(backend) // same API over any getItem/setItem/removeItem object (tests inject a fake)
// transfer.js
export function exportText(data, { appVersion, now }) // -> pretty JSON { app: 'ChemSweeper', exportedAt, schema, appVersion, note, save: data }; now = ms or Date
export function importText(text) // -> { ok, data, notes } — size cap 1 MB, validated, never executed; data null when !ok; accepts a bare save too
```

## 7. Question schema (content/questions/*.json)

Each file: `{ "module": "<module id>", "questions": [ ... ] }`.

```jsonc
{
  "id": "atom-012",               // unique, stable, never reused: <module prefix>-<3 digits>
  "v": 1,                         // content version; bump when the meaning changes
  "module": "atomic-structure", "topic": "isotopes", "objective": "atom.isotope-definition",
  "level": 2,                     // 1 recall, 2 understanding, 3 application, 4 analysis
  "type": "mc",                   // mc | multi | tf | numeric | balance | order
  "prompt": "Which pair of particles are isotopes of the same element?",
  "choices": [                    // mc / multi: 3–5 choices
    { "text": "[[^{35}_{17}Cl]] and [[^{37}_{17}Cl]]" },
    { "text": "...", "why": "Targeted feedback when this wrong option is picked (the misconception)." }
  ],
  "answer": 0,                    // mc: index; multi: [indices]; tf: true/false; numeric: number; balance: [coefficients]; order: omitted (steps are in order)
  "steps": ["..."],               // order only, in the correct order (3–6)
  "equation": "Fe + O2 -> Fe2O3", // balance only (no coefficients written)
  "lowestTerms": true,            // balance: require lowest whole-number ratio
  "tolerance": { "rel": 0.01 },   // numeric: rel or abs
  "units": "mol",                 // numeric: unit shown next to the input (null if unitless)
  "sigFigs": { "n": 3, "mode": "advise" }, // numeric, optional
  "given": { "H": 1.0, "O": 16.0 },// numeric, optional: relative atomic masses / constants the student should use (shown in the question)
  "calculator": true, "periodicTable": "allowed" | "hidden",
  "explanation": "Always present. Why the answer is right, in 1–3 sentences.",
  "misconceptions": ["isotopes-different-protons"],   // ids from content/misconceptions.json (optional)
  "criteria": ["A"],              // MYP science criteria this loosely relates to (A–D), optional
  "sources": ["openstax-chem2e-ch2"], // ids from content/references.json (required, ≥1)
  "review": "auto-validated"      // draft | auto-validated | scientifically-reviewed | educator-reviewed | published | retired
}
```
Machine-written questions are `draft` until `scripts/validate-content.js` passes, then
`auto-validated`. Nothing may claim `scientifically-reviewed` or `educator-reviewed`
unless a named human did that review (recorded in `content/reviews.json`).
