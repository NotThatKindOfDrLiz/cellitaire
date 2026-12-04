# Content contributor guide

Everything students read lives in `content/`. Content is data, never code: JSON files validated
by `scripts/validate-content.js`, which **fails the build** on any error.

## Workflow
1. Edit or add JSON in `content/`.
2. `node scripts/validate-content.js` — fix every error; read the warnings.
3. New questions start as `"review": "draft"`. When the validator passes, run
   `node scripts/validate-content.js --promote` to mark passing drafts `auto-validated`.
4. `npm run build`, play-test with `chemsweeperDev.preview('<id>')` in the browser console.
5. Check `docs/content-audit.md` for coverage gaps and near-duplicates.

## Adding a curriculum module
1. Add it to `content/curriculum.json` (`id`, `prefix` for question ids, `title`, `mvp`).
2. Create `content/curriculum/<id>.json`:
```json
{ "module": "solutions-acids",
  "topics": [ { "id": "ph-scale", "title": "The pH scale",
      "objectives": [ { "id": "acid.ph-meaning", "text": "Students can relate pH to the concentration of [[H^+]] ions qualitatively." } ] } ],
  "misconceptions": [ { "id": "strong-means-concentrated", "text": "A strong acid is the same as a concentrated acid.",
      "correction": "Strength is how fully an acid ionises; concentration is how much acid is in a given volume." } ] }
```
3. Create `content/questions/<id>.json` (`{ "module": "<id>", "questions": [] }`) and
   `content/notebook/<id>.json` (see an existing chapter for the shape).

## Defining a learning objective
One observable thing a student can do, starting "Students can …". Each objective should end up
with several questions at different levels, so mastery can be estimated fairly.

## Writing a question
```json
{
  "id": "acid-001", "v": 1,
  "module": "solutions-acids", "topic": "ph-scale", "objective": "acid.ph-meaning",
  "level": 2, "type": "mc",
  "prompt": "Solution A has pH 3 and solution B has pH 5. Which statement is correct?",
  "choices": [
    { "text": "A has a higher concentration of [[H^+]] ions than B." },
    { "text": "B is more acidic than A.", "why": "A lower pH means more acidic, so A (pH 3) is more acidic." },
    { "text": "A has twice the [[H^+]] concentration of B.", "why": "Each pH unit is a factor of 10, so two units is 100 times, not 2." },
    { "text": "Both have the same acidity because both are below 7.", "why": "Both are acidic, but the pH value tells you how acidic." }
  ],
  "answer": 0,
  "explanation": "Lower pH means a higher concentration of hydrogen ions. Each pH unit is a factor of 10, so A has 100 times the [[H^+]] concentration of B.",
  "misconceptions": [], "criteria": ["A"], "sources": ["openstax-chem2e-ch14"], "review": "draft"
}
```
Levels: 1 recall · 2 understanding · 3 application · 4 analysis (data, evidence, misconceptions).
Types: `mc`, `multi` (`answer` is an array), `tf` (`answer` true/false), `numeric`, `balance`, `order`.

### Writing good distractors
- Each wrong choice should be something a real student might believe. Give it a `why` that names
  the misunderstanding kindly and specifically.
- Avoid "all/none of the above", joke answers and trick wording. Vary where the right answer sits,
  and don't make it systematically the longest.

### Explanations
1–3 sentences on *why* the answer is right. For calculations, a short worked solution.
Never sarcastic; never "obviously".

### Numerical questions
```json
{ "type": "numeric", "prompt": "What is the mass of 0.250 mol of [[CO2]]? Use C = 12.0 and O = 16.0.",
  "given": { "C": 12.0, "O": 16.0 }, "answer": 11.0, "units": "g",
  "tolerance": { "rel": 0.01 }, "sigFigs": { "n": 3, "mode": "advise" }, "calculator": true }
```
State every constant in the prompt (and in `given` for atomic masses, school values:
H 1.0, C 12.0, N 14.0, O 16.0, Na 23.0, Mg 24.3, Al 27.0, S 32.1, Cl 35.5, K 39.1, Ca 40.1, Fe 55.8,
Cu 63.5, Zn 65.4). Make the tolerance match the data's precision. Compute answers with a script,
never by hand. Students type only the number; units are shown beside the box (markup allowed, e.g. `"g/cm^{3}"`).

### Equation-balancing questions
```json
{ "type": "balance", "prompt": "Balance the equation for the combustion of methane.",
  "equation": "CH4 + O2 -> CO2 + H2O", "answer": [1, 2, 1, 2], "lowestTerms": true }
```
Write the equation without coefficients. The validator re-balances it, checks atoms and charge,
and rejects answers that are not the unique lowest-terms solution.

### Parameterised templates
Drill questions with random-but-sensible numbers are code in `src/learning/templates.js`. Each
template has a stable `id`, a `module/topic/objective`, and `generate(rng)` returning a question in
the schema above (worked explanation included). Variants of one template share one mastery
record. Add tests in `tests/unit/templates.test.js` that recompute the answer independently.

## Chemistry markup
Inside `[[ ]]`: `[[H2O]]`, `[[Ca(OH)2]]`, `[[CuSO4·5H2O]]`, `[[SO4^2-]]`, `[[Fe^3+]]`, `[[e^-]]`,
`[[2H2(g) + O2(g) -> 2H2O(l)]]`, `[[N2 + 3H2 <=> 2NH3]]`, isotopes `[[^{35}_{17}Cl]]`.
Symbols are case-sensitive (Co ≠ CO). Charges always use `^`. `+` between species needs spaces.
Generic placeholders (X, M) are **not** chemistry: write them outside `[[ ]]` as `X_{2}Y`.
Outside `[[ ]]`: `^{..}` superscript and `_{..}` subscript, e.g. `6.022 × 10^{23} mol^{-1}`.

## Citing sources
Cite ids from `content/references.json` only. Add a new reference entry (real, openly available,
chapter-level) rather than inventing page numbers. Never cite a source you have not checked.

## Review status
`draft` → `auto-validated` (passed this script) → `scientifically-reviewed` / `educator-reviewed`
(a named human checked it; record in `content/reviews.json` as
`{ "questionId": "...", "reviewer": "name or role", "date": "YYYY-MM-DD", "status": "...", "notes": "" }`)
→ `published`. `retired` hides a question without deleting its id.

## Correcting or retiring a question
- Typo or wording fix that doesn't change the meaning: edit in place.
- Meaning or answer changes: edit and **bump `v`**.
- Wrong or harmful: set `"review": "retired"`. Never reuse an id; progress is keyed by id.
