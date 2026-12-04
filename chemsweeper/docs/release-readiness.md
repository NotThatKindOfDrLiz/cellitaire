# Release readiness — ChemSweeper 0.1.0 preview

Date: 2026-12-03 · Assessment: **ready for a private/supervised preview; not yet ready for a
public "release-ready educational product" claim** — the blockers are human content review and a
manual accessibility audit (both need people, not code).

## Implemented
**Gameplay:** classic Minesweeper engine (pure reducer, seeded RNG); Introductory / Intermediate /
Advanced / Custom boards (5–30 × 5–24); first click opens an area; flagging, chording, flood fill;
win/loss; restart same layout; **verified no-guess mode** (deductive solver: single, subset,
global-count, bounded exhaustive; generation in a Web Worker with attempt and time caps; never
mislabels); optional timer that pauses during questions, dialogs, hidden tabs and study mode;
keyboard play (arrows, Enter/Space, F, C); touch (tap, long-press, reveal/mark toggle, scroll, zoom);
resume after closing; retro desktop look in light and dark themes; original pixel art, logo, icons.

**Learning:** 373 auto-validated questions in 7 modules (matter, atomic structure, periodic table,
bonding, formulas/naming, reactions, moles) + 7 parameterised generators; types mc, multi, tf,
numeric (scientific notation, sig-fig advice, tolerances), equation balancing (atom + charge
conservation, lowest terms, atom table), ordering; misconception-specific feedback and explanations;
topic and difficulty selection (independent of board difficulty); four question frequencies;
Leitner spaced repetition with day gates and "after explanation" weighting; mastery estimates by
module/topic/objective; Energy (kJ) with anti-farming cooldown and no penalties; Spectrometer,
Probe, Containment Shield (assisted mode); assisted vs unassisted wins recorded; dedicated study
mode (Lab Review) with summary; review queue; achievements (no streaks/speed/perfection);
element-specimen collection.

**Reference:** Lab Notebook with 7 chapters (concepts, worked examples, formulas, misconceptions,
glossary, sources), interactive periodic table (PubChem data, keyboard navigable), progress and
review tabs, instrument explanations (game vs real lab). Nothing educational is locked.

**Platform:** no accounts, ads, tracking or external requests (CSP enforced); progress export /
import (validated, 1 MB cap) / delete; corrupt-save recovery; teacher share links (whitelisted);
problem-report tool; web app manifest, icons, Open Graph image; deploy config (Cloudflare Worker,
existing cellitaire.com setup).

## Partially implemented
- **Accessibility:** automated axe scans (WCAG 2.0/2.1/2.2 A/AA rules) pass on the main screen, question
  dialog, notebook, periodic table and settings, in light and dark themes; keyboard play and focus
  handling are tested. A manual screen-reader audit (VoiceOver, NVDA, TalkBack) has **not** been done,
  so WCAG 2.2 AA conformance is **not claimed**.
- **Chemical speech:** screen readers read formulas via accessible names and sub/sup markup; some
  formulas are read character-by-character (e.g. brackets).
- **Spectrometer explanation** appears in the status bar and is announced; a more prominent callout is tracked.
- **MYP criteria mapping** uses only the published criterion titles (A–D); official descriptors were not consulted.

## Deferred (tracked as GitHub issues)
Offline/PWA service worker · six remaining modules · matching, graph, diagram and formula-entry
question types · Catalyst instrument · sound effects · teacher link builder UI · Lewis structure
interactions · localisation · migrating Cellitaire to the shared learning engine · CI and preview
deployments · cross-link from Cellitaire's page.

## Scientific content review status
373 questions: **auto-validated** (structure, formula/equation syntax, balanced equations with unique
lowest-terms answers, numeric answers recomputed by the authoring scripts, references resolve,
duplicate detection). **0 scientifically reviewed, 0 educator reviewed.** Priority items for a
teacher are in [teacher-review-list.md](teacher-review-list.md). The game says this openly (About,
Notebook, educator guide).

## Curriculum assumptions
No school syllabus was available. Modules follow a proposed Grade 10 (MYP/pre-IB) sequence; the
first seven were built (the brief's recommended set). Atomic masses use common school values.
IUPAC naming and spelling (sulfur, aluminium, caesium). Concentration is in mol/dm^3. Groups 1–18.
Once the friend's son's actual syllabus is known, re-weight questions to match it.

## Test results (run 2026-12-03)
- Unit + content: **195 / 195 pass** (`npm test`) — engine, solver soundness (property tests),
  generator, chemistry parsers, balancing, numeric parsing, calculator, notation, answer checking,
  templates, scheduler, mastery, selection, rewards, schema/migrations, export/import (hostile input),
  achievements, share links, whole-bank validation.
- End-to-end: **75 pass, 5 skipped by design** (`npm run e2e`) on Desktop Chrome, Desktop Safari
  (WebKit), Android (Pixel 7 emulation) and iPhone 14 emulation: all 15 brief workflows except
  offline (deferred), plus balance/numeric questions and 4 accessibility suites.
- Not tested on real devices (physical iPhone/Android/Chromebook), Firefox or Edge.

## Performance
JS ≈ 260 KB unminified across ES modules; content bundle ≈ 470 KB JSON (≈ 100 KB gzipped). No
third-party requests. No-guess generation off the main thread: Advanced p95 ≈ 30 ms (Apple Silicon);
Chromebook-class timing not yet measured (tracked).

## Security
No `eval`/`Function`; calculator is a shunting-yard parser; all content rendered with
`textContent`/DOM nodes (no `innerHTML` with content); strict CSP (`default-src 'self'`); imports and
share links validated against whitelists with size caps and prototype-pollution guards. No secrets
in client code. No runtime dependencies; dev dependencies are Playwright and axe only
(`npm audit`: run in CI — tracked).
- The developer console hook (`chemsweeperDev`) exposes the hidden board. This only affects a
  student cheating themselves in devtools (the save in localStorage reveals the same); tracked.

## Known defects
- Dense custom no-guess boards (e.g. 30×24 with 200+ hazards) usually fail within the attempt cap; the
  game offers retry / classic / smaller board.
- Spectrometer reason text says "known hazard" for hazards proven by logic but not yet marked.

## Deployment status
Built into `extracredit/public/chemsweeper/` for the new extracredit.games Worker (owner asked for
ChemSweeper at extracredit.games/chemsweeper and /cellitaire to redirect to cellitaire.com). Deploy with
`cd extracredit && npx wrangler deploy`.

## Depends on future human review
Chemistry teacher review of content; manual accessibility audit; school syllabus; naming/trademark
check for "ChemSweeper" and the chemsweeper.com domain (not checked, not purchased).

## Decisions made without explicit product-owner guidance
Same repo and hosting path (extracredit.games/chemsweeper/); CC BY-NC-SA 4.0 licence; first seven
modules; reward and cost values (config.js); question frequency defaults (Balanced); no-guess on by
default; specimen collection as the "discovery" mechanic; removal of the non-functional sound toggle.
Owner decisions after the preview: no skip button on questions (overrides the brief's "dismissible" requirement); stray "null" on the result screen fixed.
The About text was set by the owner: Cellitaire was made for her daughter, then she got asked for more.
