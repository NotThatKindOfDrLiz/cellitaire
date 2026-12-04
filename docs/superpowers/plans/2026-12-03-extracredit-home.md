# extracredit.games Home and About Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the placeholder extracredit.games home page with the approved graph-paper design and add a one-page About.

**Architecture:** Two hand-written static HTML files with inline `<style>` and no JavaScript, served by the existing `extracredit` Worker from `extracredit/public/`. Tests reuse ChemSweeper's Playwright setup, whose web server already serves `extracredit/public` on port 8767.

**Tech Stack:** HTML, CSS, Playwright 1.65.0 + @axe-core/playwright (already installed in `chemsweeper/`).

**Spec:** `docs/superpowers/specs/2026-12-03-extracredit-home-design.md` (visual reference: `.superpowers/brainstorm/25311-1796351490/content/home-v3.html`)

## Global Constraints
- Tagline exactly: `Classic games with quick study questions between moves.`
- The text "Free, forever" must not appear anywhere.
- No JavaScript on either page; CSP `default-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'`.
- System fonts only; one accent colour `#e05a2b`; game strips teal `#2f5d62` (ChemSweeper) and pink `#d94f7c` (Cellitaire).
- Dark mode follows `prefers-color-scheme`.
- Do not modify `extracredit/public/_redirects` or `extracredit/public/chemsweeper/`.

## Review Focus
- Narrow phones (375 px): tiles stack, no horizontal scroll → test in Task 1.
- Dark mode contrast (orange accent and grey text on charcoal) → axe dark scan in Tasks 1 and 2.
- About section anchors (`#how`, `#teachers`, `#story`) actually exist → test in Task 2.
- Keyboard focus visible on tiles and links → axe + manual screenshot in Task 3.
- Cellitaire tile is an external link to `https://cellitaire.com/` (not the `/cellitaire` redirect) → test in Task 1.

---

### Task 1: Home page

**Files:**
- Modify (rewrite): `extracredit/public/index.html`
- Test: `chemsweeper/tests/e2e/extracredit.spec.js`

**Interfaces:**
- Produces: links `/about/#how`, `/about/#teachers`, `/about/#story` consumed by Task 2.

- [ ] **Step 1: Write failing tests** in `chemsweeper/tests/e2e/extracredit.spec.js` (use absolute paths `'/'`):
  - `home: tagline, tiles and links` — `h1` contains `Extra Credit`; text `Classic games with quick study questions between moves.` visible; page text does not contain `Free, forever`; link `ChemSweeper` has href `/chemsweeper/`; link `Cellitaire` has href `https://cellitaire.com/`; links with hrefs `/about/#how`, `/about/#teachers`, `/about/#story` exist; badges `No ads`, `No paywall`, `No accounts`, `No data collected` visible.
  - `home: adult links line up` — the three `.adults a` elements have bounding-box `y` values within 2 px of each other at 1280×800.
  - `home: phone layout` — at 375×740, `document.documentElement.scrollWidth <= 375` and the two tiles' `x` values are equal (stacked).
  - `home: axe light and dark` — axe (wcag2a/aa, 21a/aa, 22aa) returns no violations with `colorScheme` light and dark.
- [ ] **Step 2: Run** `cd chemsweeper && npx playwright test extracredit --project=chromium` — expected FAIL (tagline/links missing).
- [ ] **Step 3: Rewrite `extracredit/public/index.html`** to match `home-v3.html`: graph paper background (16 px grid), `h1` "Extra Credit" + `<sup>+1</sup>`, tagline, two tile links (subject labels `Chemistry · Grade 10` / `Biology · Cells`, descriptions "Minesweeper, with chemistry. Think before you react." / "Solitaire on a board shaped like a cell.", "Play →"), "More subjects are in the works.", section "For parents and educators" with three blocks in `.adults` (link text "How it works →", "For teachers →", "The story →"; links pinned to the block bottom with `margin-top:auto` in a flex column), promise badges, footer (AI-help note, GitHub link, CC BY-NC-SA 4.0). Dark mode: background `#15181b`, grid `#22272c`, ink `#f1f1f1`, tile background `#1d2125`, outline `#f1f1f1`. Visible `:focus-visible` outline 3 px `#e05a2b`.
- [ ] **Step 4: Run** the same command — expected PASS (4 tests).
- [ ] **Step 5: Commit** `git add extracredit/public/index.html chemsweeper/tests/e2e/extracredit.spec.js && git commit -m "extracredit.games: graph-paper home page"`

### Task 2: About page

**Files:**
- Create: `extracredit/public/about/index.html`
- Test: `chemsweeper/tests/e2e/extracredit.spec.js` (append)

**Interfaces:**
- Consumes: anchors linked from Task 1.

- [ ] **Step 1: Append failing tests:**
  - `about: sections and anchors` — `/about/` has elements with ids `how`, `teachers`, `story`, `privacy`, `questions`, `open-source`; page contains `I made Cellitaire for my daughter`; contains a class-link example starting `https://extracredit.games/chemsweeper/?topics=`; link to `https://github.com/NotThatKindOfDrLiz/cellitaire/blob/main/chemsweeper/docs/educator-guide.md`; a link back to `/`.
  - `about: axe light and dark` — no violations.
- [ ] **Step 2: Run** `cd chemsweeper && npx playwright test extracredit --project=chromium` — expected FAIL (404).
- [ ] **Step 3: Create `extracredit/public/about/index.html`** with the same CSS as the home page (copy the `<style>` block; small duplication accepted for two static pages) and sections in this order: How it works (questions at natural pauses, missed ones return, no penalties, Lab Notebook/Cell Atlas always free); For teachers (ChemSweeper's 7 chapters and Grade 10 level, Cellitaire's cell-biology level, the class-link parameter table `topics, level, freq, board, noguess, mode` with one example, link to the educator guide); The story (first person: "I made Cellitaire for my daughter while she was studying cell biology. Then I got asked for more."); Privacy (no accounts/ads/analytics/cookies, progress only in the browser, export/delete, Cloudflare hosting note); About the questions (written with AI help, checked by automated tests, not yet reviewed by a teacher, go with your teacher, "Report a problem" under every question, GitHub issues); Open source (CC BY-NC-SA 4.0, GitHub link). Header: "Extra Credit +1" linking to `/`.
- [ ] **Step 4: Run** — expected PASS (6 tests total).
- [ ] **Step 5: Commit** `git add extracredit/public/about chemsweeper/tests/e2e/extracredit.spec.js && git commit -m "extracredit.games: About page"`

### Task 3: Visual check and push

- [ ] **Step 1:** Screenshot `/` and `/about/` at 1280×800 and 390×844, light and dark (Playwright script in the scratchpad); review for spacing, alignment of the three links, readable dark mode.
- [ ] **Step 2:** Run the full suites: `cd chemsweeper && npm test && npx playwright test` — expected all pass (unit 195; e2e: the earlier 75 plus the 6 new tests in each of the 4 projects, 5 skipped).
- [ ] **Step 3:** `git push` to `main`. Deployment remains the owner's command: `cd extracredit && npx wrangler deploy`.
