# ADR 001 — ChemSweeper foundations

Date: 2026-12-03 · Status: accepted (product owner may revisit any item)

## Context

ChemSweeper is the second game after Cellitaire (cellitaire.com). The Phase 0 audit of
Cellitaire found:

- **Stack:** one self-contained HTML file (`dev/template.html`, ~1,400 lines of HTML/CSS/JS),
  no dependencies, no framework. `dev/build.py` validates the JSON question bank and inlines it.
- **Learning engine:** Leitner-style boxes (`INTERVALS = [3,8,20,45,90,160]`, counted in
  questions answered), missed questions return to box 0, skips return after 5 questions with no
  penalty, mastery = box ≥ 2, ATP reward 2–4 per correct answer. It works well, but it is written
  directly against the DOM and global game state (`pickQuestion`, `answer`, `finishQuestion`).
- **Persistence:** four `localStorage` keys, no export/import, no schema versioning.
- **Tests:** a console self-test (`cellitaireSelfTest()`); no automated test runner.
- **Deploy:** Cloudflare Workers static assets (`wrangler.jsonc`, `site/` folder), custom domain
  cellitaire.com.
- **License:** CC BY-NC-SA 4.0 (product owner's choice: no commercial use, share-alike).

## Decisions

1. **Same repository, sibling folder.** ChemSweeper lives in `chemsweeper/` next to Cellitaire's
   `dev/`. Cellitaire's files are not restructured. *Why:* one owner, one deploy, shared licence
   and issue tracker; a package ecosystem would be speculative with two games.
2. **Hosted at `extracredit.games/chemsweeper/`** (owner decision, 2026-12-03). extracredit.games is
   the umbrella site for the games: its own Cloudflare Worker in `extracredit/` serves
   `extracredit/public/`, and the ChemSweeper build copies the app into
   `extracredit/public/chemsweeper/`. `extracredit.games/cellitaire` redirects (302) to cellitaire.com,
   which keeps its own Worker and is unchanged.
3. **Plain ES modules, no runtime dependencies, no bundler.** Same spirit as Cellitaire, but
   split into modules because ChemSweeper's engine, solver and chemistry validators need real unit
   tests. Browsers load the modules directly; total JS is small.
4. **Tests:** Node 22's built-in `node --test` for unit/content tests (zero dependencies);
   Playwright (dev-only) for end-to-end tests.
5. **Learning engine is ported, not extracted.** Cellitaire's algorithm is reimplemented as pure,
   game-agnostic modules in `chemsweeper/src/learning/`. Cellitaire keeps its own copy for now.
   *Why:* extracting from Cellitaire would mean restructuring a working single-file game
   (explicitly out of scope). Migrating Cellitaire onto the shared engine is tracked as a backlog
   issue, to be done only once ChemSweeper proves the engine.
6. **Content is JSON, validated at build time.** `scripts/validate-content.js` fails the build on
   structural, chemical (formula/equation) and numeric errors, then writes a merged
   `content/bank.json`. Machine-written content can reach `auto-validated` at most; human review
   statuses require a recorded reviewer.
7. **Periodic-table data:** PubChem periodic table dataset (NIH), snapshot retrieved 2026-12-03,
   converted by `scripts/build-elements.js`. Questions that need atomic masses state the
   rounded school values they use.
8. **Offline/PWA:** deferred from the first preview (tracked issue). The app has no backend and
   loads only same-origin files, so adding a versioned service worker later is low-risk.
9. **Licence:** CC BY-NC-SA 4.0, same as Cellitaire. Third-party data: PubChem (public domain,
   US government work) and OpenStax citations (CC BY 4.0; cited, not copied).
10. **Privacy:** no network requests except loading the game's own files; progress lives in one
    `localStorage` key (`chemsweeper.save`) and can be exported, imported and deleted.
