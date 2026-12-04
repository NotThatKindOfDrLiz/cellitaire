// Generate the 42 expedition puzzles (6 regions x 7) into content/levels.json.
// Deterministic (seeded). Each candidate room is solved; the solver's fewest-push solution
// sets the par, and candidates are scored so difficulty rises through the journey.
// Usage: node scripts/generate-levels.js [--trials N]
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRng } from '../src/engine/rng.js';
import { parseLevel } from '../src/engine/puzzle.js';
import { solve } from '../src/engine/solver.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const trialsArg = process.argv.indexOf('--trials');
const TRIALS = trialsArg > 0 ? Number(process.argv[trialsArg + 1]) : 1500;

// Two hand-made tutorial rooms open the journey.
const TUTORIAL = [
  ['#########',
   '#       #',
   '# @ $ . E',
   '#       #',
   '#########'],
  ['########',
   '#   #  #',
   '# @ $  #',
   '#   # .#',
   '#  $  .#',
   '#      #',
   '###E####'],
];

// [interior width, height, blocks, min pushes, wall density] per region
const REGIONS = [
  { w: 6, h: 5, blocks: [1, 1, 1, 2, 2], pushes: [3, 6], density: 0.12 },
  { w: 7, h: 5, blocks: [2], pushes: [5, 9], density: 0.14 },
  { w: 7, h: 6, blocks: [2], pushes: [7, 12], density: 0.16 },
  { w: 7, h: 6, blocks: [2, 2, 3], pushes: [9, 15], density: 0.16 },
  { w: 8, h: 6, blocks: [3], pushes: [10, 18], density: 0.17 },
  { w: 8, h: 7, blocks: [3], pushes: [12, 22], density: 0.18 },
];
const PER_REGION = 7;

function makeRoom(rng, W, H, nBlocks, density) {
  const w = W + 2, h = H + 2;
  const g = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (x === 0 || y === 0 || x === w - 1 || y === h - 1) ? '#' : ' '));
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (rng.next() < density) g[y][x] = '#';
  // keep the largest connected floor area
  const floor = [];
  const seen = new Set();
  let best = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    if (g[y][x] !== ' ' || seen.has(y * w + x)) continue;
    const comp = []; const q = [[x, y]]; seen.add(y * w + x);
    while (q.length) { const [cx, cy] = q.pop(); comp.push([cx, cy]); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = cx + dx, ny = cy + dy; if (g[ny][nx] === ' ' && !seen.has(ny * w + nx)) { seen.add(ny * w + nx); q.push([nx, ny]); } } }
    if (comp.length > best.length) best = comp;
  }
  const keep = new Set(best.map(([x, y]) => y * w + x));
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (!keep.has(y * w + x)) g[y][x] = '#';
  floor.push(...best);
  if (floor.length < nBlocks * 2 + 6) return null;
  // exit: an opening in the outer wall next to a floor cell
  const doors = [];
  for (const [x, y] of floor) {
    if (x === 1) doors.push([0, y]); if (x === w - 2) doors.push([w - 1, y]);
    if (y === 1) doors.push([x, 0]); if (y === h - 2) doors.push([x, h - 1]);
  }
  if (!doors.length) return null;
  const [ex, ey] = doors[rng.int(doors.length)];
  g[ey][ex] = 'E';
  const cells = rng.shuffle(floor);
  // blocks never start against a wall on two sides (instant dead) — the solver also rejects those
  const take = cells.slice(0, nBlocks * 2 + 1);
  for (let i = 0; i < nBlocks; i++) { const [x, y] = take[i]; g[y][x] = '.'; }
  for (let i = nBlocks; i < nBlocks * 2; i++) { const [x, y] = take[i]; g[y][x] = '$'; }
  const [px, py] = take[nBlocks * 2]; g[py][px] = '@';
  return g.map(r => r.join(''));
}

/** How interesting a solution is: pushes plus a bonus for changing which block / direction is pushed. */
function score(sol) {
  let turns = 0, prev = null;
  for (const d of sol.moves) { if (prev && d !== prev) turns++; prev = d; }
  return sol.pushes * 2 + turns;
}

const rng = createRng(20261204);
const levels = [];
TUTORIAL.forEach((rows, i) => {
  const { board, state } = parseLevel(rows);
  const sol = solve(board, state);
  if (!sol || sol.unknown) throw new Error(`tutorial ${i} unsolvable`);
  levels.push({ region: 1, index: i, rows, par: { moves: sol.moves.length, pushes: sol.pushes } });
});

const seenRooms = new Set(levels.map(l => l.rows.join('/')));
for (let r = 0; r < REGIONS.length; r++) {
  const spec = REGIONS[r];
  const start = r === 0 ? TUTORIAL.length : 0;
  for (let i = start; i < PER_REGION; i++) {
    const nBlocks = spec.blocks[Math.min(i - start, spec.blocks.length - 1)];
    const t = (i - start) / Math.max(1, PER_REGION - start - 1);
    const minPush = Math.round(spec.pushes[0] + t * (spec.pushes[1] - spec.pushes[0]));
    let best = null;
    for (let k = 0; k < TRIALS; k++) {
      const rows = makeRoom(rng, spec.w, spec.h, nBlocks, spec.density);
      if (!rows || seenRooms.has(rows.join('/'))) continue;
      const { board, state } = parseLevel(rows);
      const sol = solve(board, state, { maxStates: 60000 });
      if (!sol || sol.unknown || sol.pushes < minPush) continue;
      const s = score(sol);
      // prefer close to the target difficulty, not the hardest possible
      const fit = -Math.abs(sol.pushes - minPush * 1.2) + s * 0.05;
      if (!best || fit > best.fit) best = { rows, sol, fit };
    }
    if (!best) throw new Error(`region ${r + 1} level ${i + 1}: no candidate (try more --trials)`);
    seenRooms.add(best.rows.join('/'));
    levels.push({ region: r + 1, index: i, rows: best.rows, par: { moves: best.sol.moves.length, pushes: best.sol.pushes } });
    console.log(`region ${r + 1} level ${i + 1}: ${nBlocks} blocks, ${best.sol.pushes} pushes, ${best.sol.moves.length} moves`);
  }
}
writeFileSync(join(ROOT, 'content/levels.json'), JSON.stringify({ version: 1, levels }, null, 1) + '\n');
console.log(`${levels.length} levels written`);
