// Board generation: classic (one random attempt) and no-guess (verified by canSolve).
// Pure: randomness only from the seeded rng, time only from the injected `now`.

import { createRng, hashSeed } from '../engine/rng.js';
import { placeHazards, neighbors } from '../engine/game.js';
import { canSolve } from './solver.js';

/** How many local repairs to try on one layout before starting again from a fresh one. */
export const REPAIRS_PER_LAYOUT = 10;

/** Seed for the k-th fresh layout of a generation run (k = 0 is the base seed itself). */
export function attemptSeed(seed, k) {
  return k === 0 ? Number(seed) >>> 0 : hashSeed(`${Number(seed) >>> 0}/${k}`);
}

/**
 * -> { ok: true, hazards, verified, attempts } | { ok: false, reason: 'budget'|'impossible', attempts }
 * `attempts` counts layouts checked with canSolve (fresh layouts plus repaired variants);
 * a classic layout counts as one attempt.
 * `now` is injected (ms). Without it, only maxAttempts bounds the work.
 */
export function generateLayout({
  width,
  height,
  hazards,
  firstIndex,
  seed,
  noGuess = false,
  maxAttempts = 200,
  timeBudgetMs = 1500,
  now = () => 0,
  techniques,
}) {
  const n = width * height;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    !Number.isInteger(hazards) ||
    hazards < 1 ||
    hazards > n - 1 ||
    !Number.isInteger(firstIndex) ||
    firstIndex < 0 ||
    firstIndex >= n
  ) {
    return { ok: false, reason: 'impossible', attempts: 0 };
  }

  if (!noGuess) {
    const layout = placeHazards({ width, height, hazards, firstIndex, rng: createRng(seed) });
    return { ok: true, hazards: layout, verified: false, attempts: 1 };
  }

  const start = now();
  const outOfTime = () => now() - start >= timeBudgetMs;
  const protectedSet = new Set([firstIndex]);
  if (n - 9 >= hazards) for (const j of neighbors(firstIndex, width, height)) protectedSet.add(j);
  const nbrs = Array.from({ length: n }, (_, i) => neighbors(i, width, height));

  let attempts = 0;
  for (let k = 0; attempts < maxAttempts; k++) {
    if (outOfTime()) return { ok: false, reason: 'budget', attempts };
    const layoutSeed = attemptSeed(seed, k);
    let layout = placeHazards({ width, height, hazards, firstIndex, rng: createRng(layoutSeed) });
    attempts++;
    let result = canSolve({ width, height, hazards: layout, firstIndex, techniques });
    if (result.solved) return { ok: true, hazards: layout, verified: true, attempts };

    // Repair: move hazards around the region where the solver got stuck and check again
    // from scratch. Keep a change if the solver gets at least as far as before.
    const rng = createRng(hashSeed(`repair/${layoutSeed}`));
    for (let r = 0; r < REPAIRS_PER_LAYOUT && attempts < maxAttempts; r++) {
      if (outOfTime()) return { ok: false, reason: 'budget', attempts };
      if (!result.stuckAt) break;
      const candidate = repair(layout, result.stuckAt, { n, nbrs, protectedSet, rng });
      if (!candidate) break;
      attempts++;
      const res = canSolve({ width, height, hazards: candidate, firstIndex, techniques });
      if (res.solved) return { ok: true, hazards: candidate, verified: true, attempts };
      if (res.revealed >= result.revealed) {
        layout = candidate;
        result = res;
      }
    }
  }
  return { ok: false, reason: 'budget', attempts };
}

// Move one hazard into or out of the stuck frontier. -> new sorted layout, or null.
function repair(layout, view, { n, nbrs, protectedSet, rng }) {
  const isHazard = new Uint8Array(n);
  for (const h of layout) isHazard[h] = 1;
  const revealed = new Uint8Array(n);
  for (const c of view.cells) if (c.state === 'revealed') revealed[c.i] = 1;
  const frontier = [];
  const interiorFree = [];
  const interiorHazards = [];
  for (let i = 0; i < n; i++) {
    if (revealed[i] || protectedSet.has(i)) continue;
    const touches = nbrs[i].some((j) => revealed[j]);
    const flagged = view.cells[i].state === 'flagged';
    if (touches) {
      if (!flagged) frontier.push(i);
    } else if (isHazard[i]) interiorHazards.push(i);
    else interiorFree.push(i);
  }
  if (frontier.length === 0) return null;
  const f = frontier[rng.int(frontier.length)];
  let from;
  let to;
  if (isHazard[f]) {
    from = f;
    let pool = interiorFree;
    if (pool.length === 0) pool = frontier.filter((i) => !isHazard[i]);
    if (pool.length === 0) return null;
    to = pool[rng.int(pool.length)];
  } else {
    to = f;
    let pool = interiorHazards;
    if (pool.length === 0) pool = frontier.filter((i) => isHazard[i]);
    if (pool.length === 0) return null;
    from = pool[rng.int(pool.length)];
  }
  isHazard[from] = 0;
  isHazard[to] = 1;
  const out = [];
  for (let i = 0; i < n; i++) if (isHazard[i]) out.push(i);
  return out;
}
