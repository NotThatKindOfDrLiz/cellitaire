# extracredit.games home and About pages — design

Date: 2026-12-03 · Status: approved by owner · Size: small change

## Intent
extracredit.games is the umbrella home for the study games (ChemSweeper, Cellitaire, more later).
The home page should **get a student into a game fast** and give **parents and educators a place to
learn about the project**. Personality without being juvenile or cheesy.

## Decisions (owner)
- Layout A, "game shelf": game tiles first, adults' section below.
- Look: graph paper background, heavy modern type, thick black outlines, one orange accent ("+1").
  The notebook style was too juvenile; transcript/specimen/retro were not chosen.
- Tagline exactly: "Classic games with quick study questions between moves." No "Free, forever".
- Parents/educators material on **one** About page with sections (not separate pages).
- The three links at the bottom of the adults' blocks line up.
- Origin story: "I made Cellitaire for my daughter … then I got asked for more."

## Approaches considered
1. **Two hand-written static HTML pages** in `extracredit/public/` (chosen): nothing to build, no
   dependencies, trivially deployable with the existing Worker.
2. Template + build script for shared header/footer: unnecessary for two pages.
3. Reusing ChemSweeper's module code/UI: couples the umbrella site to one game.

## Design
**Home (`/`)** — matches mockup `home-v3`:
- "Extra Credit" + orange "+1", tagline above.
- Two game tiles (ChemSweeper → `/chemsweeper/`, Cellitaire → `https://cellitaire.com/`), each with
  subject label, one-line description, "Play →", and a strip in the game's colour (teal / pink).
- "More subjects are in the works." (no named future games).
- "For parents and educators": How it works · In the classroom · Why this exists — short text, links
  aligned at the bottom, each to a section of `/about/`.
- Promise badges: No ads · No paywall · No accounts · No data collected.
- Footer: AI-help/accuracy note, GitHub, CC BY-NC-SA 4.0.

**About (`/about/`)** — same style, sections: How it works; For teachers (coverage, class-link example,
link to the educator guide on GitHub); The story (owner's voice); Privacy; About the questions (AI-written,
auto-tested, not yet teacher-reviewed, how to report); Open source.

## Builder's calls (owner can override)
- Dark mode: charcoal graph paper with the same accent, following the device setting.
- Phones: tiles stack; single column.
- Subject labels "Chemistry · Grade 10" and "Biology · Cells".
- Static CSP; no JavaScript on either page; system fonts only.

## Done when
Links work (incl. `/cellitaire` redirect untouched), automated axe scan passes on both pages in light
and dark, phone and desktop screenshots reviewed, committed to `main`. Deploy is the owner's command.
