# ChemSweeper for educators

ChemSweeper is a free Minesweeper game with optional chemistry practice, at
**extracredit.games/chemsweeper/**. It needs no accounts and collects no data, so students can start
in seconds on a Chromebook, phone or laptop.

## Who it is for
Students aged about 14–16 in Grade 10 chemistry (IB MYP, pre-IB, honours or equivalent).
ChemSweeper is an independent resource. It is **not affiliated with or endorsed by the International
Baccalaureate Organization**, and its course outline is a proposal, not an official syllabus.

## Coverage (version 0.1 preview)
373 questions plus 7 generators for unlimited calculation practice, across seven chapters:
matter; atomic structure; the periodic table; bonding; formulas and naming; reactions (including
equation balancing); moles and stoichiometry. Each question is tagged recall, understanding,
application or analysis, and loosely mapped to MYP sciences criteria A–D where clear. Six further
chapters (acids and bases, energetics, rates and equilibrium, redox, organic, inquiry skills) are
planned. If your course is organised differently, tell us and we can re-order or add material.

**Review status.** Questions and notes were written with AI assistance and checked by automated
tests (formula syntax, equation balance, calculations, duplicates). **No teacher has reviewed them
yet.** The items we'd most like a chemistry teacher to check are listed in
[teacher-review-list.md](teacher-review-list.md).

## How the game supports learning
- **Retrieval practice:** questions appear at natural pauses in play; students can also ask for one.
- **Spaced review:** missed questions return after a few questions; correct ones return at growing
  gaps; the top levels need recall after 1, 3 and 7 days.
- **Feedback:** every question has an explanation; wrong options explain the specific misconception.
- **Autonomy:** students choose topics, difficulty and how often questions appear (or turn them off).
- **Wrong answers don't count against a player's score:** a wrong answer earns no energy and loses no progress. Questions can't be skipped; a student who isn't sure makes their best guess and reads the explanation. Losing a game never loses learning progress.
- **Lab Notebook:** every chapter's notes, worked examples, misconceptions, glossary and an
  interactive periodic table are always free to read — nothing educational is locked.

## Setting up a class link
Add settings to the address. Only these public values are read; nothing personal is ever put in or
read from a link.

| Parameter | Values | Example |
|---|---|---|
| `topics` | comma-separated chapter ids: `matter`, `atomic-structure`, `periodic-table`, `bonding`, `formulas`, `reactions`, `moles` | `topics=bonding,moles` |
| `level` | any of 1–4 | `level=2,3` |
| `freq` | `classic`, `casual`, `balanced`, `study` | `freq=study` |
| `board` | `introductory`, `intermediate`, `advanced` | `board=introductory` |
| `noguess` | `1` or `0` | `noguess=1` |
| `mode` | `play` or `study` (opens a study session) | `mode=study` |

Example: `https://extracredit.games/chemsweeper/?topics=bonding,moles&level=2,3&freq=study&mode=study`

The link changes that student's settings on that device; they can change them back in Settings.

## What mastery estimates mean
Each question sits at a level from 0 to 5 that rises with correct answers spread over time; a
chapter's mastery is the average across its questions (shown as a percentage). It reflects
performance on ChemSweeper questions only. **It is not a grade, and short game questions are not a
complete assessment of any MYP criterion.** It never uses speed, time played or game wins.

## Data
None collected. Progress is stored only in the student's browser. Students can export a progress
file, import it on another device, or delete everything in Settings. See [privacy.md](privacy.md).

## Reporting errors and requesting coverage
Under every question there is **Report a problem**, which produces a short report (question id and
version only) to email to you or post on GitHub. Teachers can request topics or report issues at
https://github.com/NotThatKindOfDrLiz/cellitaire/issues.

## Limitations
- Short questions can't assess practical skills, extended writing or experimental design in depth.
- Calculation answers are checked numerically within a tolerance; the working is not marked.
- Progress lives on one device unless the student exports it.
