# Expédition SVT

A block-pushing puzzle adventure with French SVT questions for **cinquième** (cycle 4), built around one class's course: P1 nutrition des animaux, nutrition des végétaux, alimentation humaine, effort physique; P2 séismes, volcans. Part of [Extra Credit](https://extracredit.games/). Played at **extracredit.games/expedition/**.

- 6 regions (one per chapter), 7 rooms each, played in order as one journey.
- Push every block onto a circle to open the exit. Undo and restart are free; hints (play the next moves up to the next push) cost one.
- A checkpoint question after each new room (three at the end of a region). A correct answer earns a hint; a wrong one costs nothing. Missed questions come back (Leitner boxes).
- The Carnet shows progress per chapter and offers 5-question reviews of chapters already reached.
- Plain ES modules, no runtime dependencies, no build step beyond copying. Progress stays in `localStorage` (`expedition.save`).

## Commands
```
npm test            # unit tests: engine, solver, every level solvable, question bank, learning, save
npm run validate    # check the question bank and write content/bundle.json
npm run levels      # regenerate content/levels.json (deterministic; ~5 min)
npm run build       # validate, then copy into ../extracredit/public/expedition/
npm run e2e         # Playwright: Chrome, Safari, Android, iPhone (+ axe accessibility)
```
Deploy: `cd ../extracredit && npx wrangler deploy`.

## Content
`content/questions/ch<N>-*.json`: 244 questions (qcm, vrai/faux, ordre, raisonnement « Je vois que… Or je sais que… Donc… »), about a fifth with a graph, table or document. The schema and every rule are enforced by `scripts/validate-questions.js`.

Questions were written with AI help and checked by automated tests; **not yet reviewed by a teacher**. Items the writers flagged for a teacher to check:
- c2-030: steps of the starch test (some classes skip the boiling-water step).
- c2-025: stomata more numerous on the underside "chez la plupart des plantes".
- c1-015, c1-031: amidon digested « en glucose » (usual 5e simplification).
- c3-040: sugar reference of 25 g/day (WHO ideal adult target).
- c3-016: simplified two-group version of Lind's 1747 scurvy experiment.
- c4-032: mentions the moelle épinière on the nerve-message path.
- c5-019: Le Teil 2019 given as magnitude 4,9 (Mw; some sources give ML 5,4).
- c6-012: point chaud wording; c6-037: Etna placed on a plate boundary (school simplification).

## Levels
`scripts/generate-levels.js` builds random rooms, solves each with the fewest-push solver (`src/engine/solver.js`) and keeps the best fit for a difficulty that rises through the journey. Two hand-made tutorial rooms open region 1. A room's "Objectif" is the solver's move count; at or under it earns 3 stars.
