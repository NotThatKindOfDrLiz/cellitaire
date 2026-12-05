# Expédition SVT

A block-pushing puzzle adventure with French SVT questions for **cinquième** (cycle 4), built around one class's course: P1 nutrition des animaux, nutrition des végétaux, alimentation humaine, effort physique; P2 séismes, volcans; plus *la dynamique des fluides sur Terre* (météo et climat, vents, anticyclones et dépressions, courants océaniques) from a later cours-bilan. Part of [Extra Credit](https://extracredit.games/). Played at **extracredit.games/expedition/**.

- 6 regions (one per chapter), 7 rooms each, played in order as one journey.
- Region 7, *L’océan et le ciel* (chapter 7, la dynamique des fluides), sits beside the journey and is open from the start; its progress is kept separately (`save.open`).
- Push every block onto a circle to open the exit. Undo and restart are free; hints (play the next moves up to the next push) cost one.
- A checkpoint question after each new room (three at the end of a region). A correct answer earns a hint; a wrong one earns none. Missed questions come back (Leitner boxes).
- The Carnet shows progress per chapter and offers 5-question reviews of chapters already reached.
- Plain ES modules, no runtime dependencies, no build step beyond copying. Progress stays in `localStorage` (`expedition.save`).

## Commands
```
npm test            # unit tests: engine, solver, every level solvable, question bank, learning, save
npm run validate    # check the question bank and write content/bundle.json
npm run levels      # regenerate content/levels.json (deterministic; ~5 min)
npm run levels:open # regenerate only the open regions, keeping the journey rooms
npm run build       # validate, then copy into ../extracredit/public/expedition/
npm run e2e         # Playwright: Chrome, Safari, Android, iPhone (+ axe accessibility)
```
Deploy: `cd ../extracredit && npx wrangler deploy`.

## Content
`content/questions/ch<N>-*.json`: 290 questions (qcm, vrai/faux, ordre, raisonnement « Je vois que… Or je sais que… Donc… »), about a fifth with a graph, table or document. The schema and every rule are enforced by `scripts/validate-questions.js`.

Questions were written with AI help and checked by automated tests; **not yet reviewed by a teacher**. Items the writers flagged for a teacher to check:
- c2-030: steps of the starch test (some classes skip the boiling-water step).
- c2-025: stomata more numerous on the underside "chez la plupart des plantes".
- c1-015, c1-031: amidon digested « en glucose » (usual 5e simplification).
- c3-040: sugar reference of 25 g/day (WHO ideal adult target).
- c3-016: simplified two-group version of Lind's 1747 scurvy experiment.
- c4-032: mentions the moelle épinière on the nerve-message path.
- c5-019: Le Teil 2019 given as magnitude 4,9 (Mw; some sources give ML 5,4).
- c6-012: point chaud wording; c6-037: Etna placed on a plate boundary (school simplification).
- c7-013: rounded yearly-average solar energy by latitude (420 / 380 / 250 / 175 W/m²).
- c7-041: Brest 7 °C vs Saint-Jean de Terre-Neuve −5 °C January means (rounded).
- c7-046: global temperature anomaly curve (rounded, reference 1951-1980).
- Chapter 7 follows the class cours-bilan; like the cours, it says the Earth's rotation deflects winds and currents without naming the Coriolis effect.

## Levels
`scripts/generate-levels.js` builds random rooms, solves each with the fewest-push solver (`src/engine/solver.js`) and keeps the best fit for a difficulty that rises through the journey. Two hand-made tutorial rooms open region 1. Open regions use their own seed, so adding one never changes the journey rooms. A room's "Objectif" is the solver's move count; at or under it earns 3 stars.
