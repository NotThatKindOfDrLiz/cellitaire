// Minesweeper rules: plain-data state + pure reducer.
// Pure module: no DOM, no storage, no clock, no Math.random().

import { createRng } from './rng.js';
import { deduce } from '../solver/solver.js';

export const DIFFICULTIES = {
  introductory: { width: 9, height: 9, hazards: 10 },
  intermediate: { width: 16, height: 16, hazards: 40 },
  advanced: { width: 30, height: 16, hazards: 99 },
};

export const LIMITS = { minSize: 5, maxWidth: 30, maxHeight: 24, minHazards: 1 /* max = cells - 9 */ };

export function validateConfig({ width, height, hazards } = {}) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || !Number.isInteger(hazards)) {
    return { ok: false, error: 'Width, height and number of hazards must be whole numbers.' };
  }
  if (width < LIMITS.minSize || width > LIMITS.maxWidth) {
    return { ok: false, error: `Width must be between ${LIMITS.minSize} and ${LIMITS.maxWidth}.` };
  }
  if (height < LIMITS.minSize || height > LIMITS.maxHeight) {
    return { ok: false, error: `Height must be between ${LIMITS.minSize} and ${LIMITS.maxHeight}.` };
  }
  const max = width * height - 9;
  if (hazards < LIMITS.minHazards || hazards > max) {
    return { ok: false, error: `Number of hazards must be between ${LIMITS.minHazards} and ${max} for a ${width} × ${height} board.` };
  }
  return { ok: true, config: { width, height, hazards } };
}

export function neighbors(index, width, height) {
  const x = index % width;
  const y = (index - x) / width;
  const out = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < width && ny >= 0 && ny < height) out.push(ny * width + nx);
    }
  }
  return out;
}

/**
 * Classic hazard placement (shared with generate.js so both are reproducible from a seed).
 * The first index and its neighbours stay clear when cells - 9 >= hazards; otherwise only
 * the first index is guaranteed clear. -> sorted hazard indices.
 */
export function placeHazards({ width, height, hazards, firstIndex, rng }) {
  const n = width * height;
  const excluded = new Set([firstIndex]);
  if (n - 9 >= hazards) for (const j of neighbors(firstIndex, width, height)) excluded.add(j);
  const candidates = [];
  for (let i = 0; i < n; i++) if (!excluded.has(i)) candidates.push(i);
  if (candidates.length < hazards) throw new RangeError('Too many hazards for this board.');
  return rng.shuffle(candidates).slice(0, hazards).sort((a, b) => a - b);
}

export function newGame({ width, height, hazards, seed, noGuess = false }) {
  const check = validateConfig({ width, height, hazards });
  if (!check.ok) throw new RangeError(check.error);
  return {
    v: 1,
    width,
    height,
    hazardCount: hazards,
    seed: Number(seed) >>> 0,
    noGuess: Boolean(noGuess),
    verified: false,
    status: 'ready',
    hazards: null,
    cells: 'h'.repeat(width * height),
    firstIndex: null,
    explodedIndex: null,
    shieldArmed: false,
    assisted: false,
    moves: 0,
  };
}

export function applyLayout(state, { hazards, firstIndex, verified }) {
  const n = state.width * state.height;
  const sorted = [...hazards].sort((a, b) => a - b);
  if (sorted.length !== state.hazardCount) throw new RangeError('Layout has the wrong number of hazards.');
  for (let k = 0; k < sorted.length; k++) {
    if (!Number.isInteger(sorted[k]) || sorted[k] < 0 || sorted[k] >= n) throw new RangeError('Layout has a hazard off the board.');
    if (k > 0 && sorted[k] === sorted[k - 1]) throw new RangeError('Layout repeats a hazard.');
  }
  if (!Number.isInteger(firstIndex) || firstIndex < 0 || firstIndex >= n) throw new RangeError('First tile is off the board.');
  if (sorted.includes(firstIndex)) throw new RangeError('The first tile cannot be a hazard.');
  return {
    ...state,
    hazards: sorted,
    firstIndex,
    verified: Boolean(verified),
    status: 'playing',
    cells: 'h'.repeat(n),
    explodedIndex: null,
    moves: 0,
  };
}

// ---------- internal helpers (all work on copies) ----------

function hazardMask(state) {
  const mask = new Uint8Array(state.width * state.height);
  if (state.hazards) for (const h of state.hazards) mask[h] = 1;
  return mask;
}

function countAt(i, mask, width, height) {
  let c = 0;
  for (const j of neighbors(i, width, height)) c += mask[j];
  return c;
}

function countRevealed(cells) {
  let r = 0;
  for (let i = 0; i < cells.length; i++) if (cells[i] === 'r') r++;
  return r;
}

const noop = (state, reason) => ({ state, events: [{ type: 'noop', reason }] });

/**
 * Reveal `starts` (safe tiles) on a mutable cell array, flood-filling zeros iteratively.
 * Flagged tiles are never auto-revealed. Returns newly revealed indices in order.
 */
function floodReveal(cells, starts, mask, width, height) {
  const out = [];
  const stack = [...starts].reverse();
  while (stack.length) {
    const i = stack.pop();
    if (cells[i] === 'r') continue;
    cells[i] = 'r';
    out.push(i);
    if (countAt(i, mask, width, height) === 0) {
      for (const j of neighbors(i, width, height)) if (cells[j] === 'h') stack.push(j);
    }
  }
  return out;
}

/**
 * Reveal a list of tiles the player chose (single reveal, chord, or assisted reveal).
 * Handles shield, loss and win. `cellsArr` is a fresh mutable copy.
 */
function revealTiles(state, cellsArr, targets, extra = {}) {
  const { width, height } = state;
  const mask = hazardMask(state);
  const events = [];
  let shieldArmed = state.shieldArmed;
  const safeStarts = [];
  let lostIndex = null;
  const shielded = [];
  for (const i of targets) {
    if (mask[i]) {
      if (shieldArmed) {
        shieldArmed = false;
        cellsArr[i] = 'f';
        shielded.push(i);
      } else if (lostIndex === null) {
        lostIndex = i;
      }
    } else safeStarts.push(i);
  }
  const revealed = floodReveal(cellsArr, safeStarts, mask, width, height);
  if (revealed.length) events.push({ type: 'revealed', indices: revealed });
  for (const i of shielded) events.push({ type: 'shielded', index: i });
  const next = { ...state, ...extra, shieldArmed, moves: state.moves + 1 };
  if (lostIndex !== null) {
    cellsArr[lostIndex] = 'r';
    events.push({ type: 'lost', index: lostIndex });
    return { state: { ...next, cells: cellsArr.join(''), status: 'lost', explodedIndex: lostIndex }, events };
  }
  if (countRevealed(cellsArr) === width * height - state.hazardCount) {
    for (const h of state.hazards) cellsArr[h] = 'f';
    events.push({ type: 'won' });
    return { state: { ...next, cells: cellsArr.join(''), status: 'won' }, events };
  }
  return { state: { ...next, cells: cellsArr.join('') }, events };
}

function inBounds(state, index) {
  return Number.isInteger(index) && index >= 0 && index < state.width * state.height;
}

export function reduce(state, action) {
  const type = action && action.type;
  if (type === 'restart') {
    return {
      state: {
        ...state,
        status: state.hazards ? 'playing' : 'ready',
        cells: 'h'.repeat(state.width * state.height),
        explodedIndex: null,
        shieldArmed: false,
        moves: 0,
      },
      events: [],
    };
  }
  if (state.status === 'won' || state.status === 'lost') return noop(state, 'game-over');

  switch (type) {
    case 'reveal': {
      const { index } = action;
      if (!inBounds(state, index)) return noop(state, 'out-of-bounds');
      if (state.cells[index] === 'r') return noop(state, 'already-revealed');
      if (state.cells[index] === 'f') return noop(state, 'flagged');
      let s = state;
      if (!s.hazards) {
        const hazards = placeHazards({ width: s.width, height: s.height, hazards: s.hazardCount, firstIndex: index, rng: createRng(s.seed) });
        s = { ...s, hazards, firstIndex: index, verified: false, status: 'playing' };
      }
      return revealTiles(s, s.cells.split(''), [index]);
    }
    case 'flag': {
      const { index } = action;
      if (!inBounds(state, index)) return noop(state, 'out-of-bounds');
      const c = state.cells[index];
      if (c === 'r') return noop(state, 'already-revealed');
      const on = c === 'h';
      const cells = state.cells.slice(0, index) + (on ? 'f' : 'h') + state.cells.slice(index + 1);
      return { state: { ...state, cells, moves: state.moves + 1 }, events: [{ type: 'flagged', index, on }] };
    }
    case 'chord': {
      const { index } = action;
      if (!inBounds(state, index)) return noop(state, 'out-of-bounds');
      if (state.status !== 'playing') return noop(state, 'not-started');
      if (state.cells[index] !== 'r') return noop(state, 'not-revealed');
      const mask = hazardMask(state);
      const count = countAt(index, mask, state.width, state.height);
      const nb = neighbors(index, state.width, state.height);
      let flags = 0;
      const hidden = [];
      for (const j of nb) {
        if (state.cells[j] === 'f') flags++;
        else if (state.cells[j] === 'h') hidden.push(j);
      }
      if (count === 0 || flags !== count) return noop(state, 'flags-do-not-match');
      if (hidden.length === 0) return noop(state, 'nothing-to-reveal');
      return revealTiles(state, state.cells.split(''), hidden);
    }
    case 'assist':
      return assist(state, action);
    default:
      return noop(state, 'unknown-action');
  }
}

function assist(state, action) {
  switch (action.kind) {
    case 'shield': {
      if (state.shieldArmed) return noop(state, 'already-armed');
      return { state: { ...state, shieldArmed: true, assisted: true }, events: [] };
    }
    case 'probe': {
      const { index } = action;
      if (!inBounds(state, index)) return noop(state, 'out-of-bounds');
      if (state.status !== 'playing') return noop(state, 'not-started');
      if (state.cells[index] === 'r') return noop(state, 'already-revealed');
      const hazard = state.hazards.includes(index);
      return { state: { ...state, assisted: true }, events: [{ type: 'probe', index, hazard }] };
    }
    case 'reveal-safe': {
      const { index } = action;
      if (!inBounds(state, index)) return noop(state, 'out-of-bounds');
      if (state.status !== 'playing') return noop(state, 'not-started');
      if (state.cells[index] === 'r') return noop(state, 'already-revealed');
      // Only reveal what the solver can prove from the player's own view.
      const proof = deduce(playerView(state), { totalHazards: state.hazardCount });
      if (!proof.safe.includes(index)) return noop(state, 'not-proven-safe');
      const cells = state.cells.split('');
      cells[index] = 'h'; // a wrong flag on a proven-safe tile is lifted
      return revealTiles(state, cells, [index], { assisted: true });
    }
    default:
      return noop(state, 'unknown-assist');
  }
}

export function playerView(state) {
  const { width, height, status } = state;
  const n = width * height;
  const ended = status === 'won' || status === 'lost';
  const mask = hazardMask(state);
  const cells = new Array(n);
  let flagsPlaced = 0;
  for (let i = 0; i < n; i++) {
    const c = state.cells[i];
    const cell = { i, state: c === 'r' ? 'revealed' : c === 'f' ? 'flagged' : 'hidden' };
    if (c === 'f') flagsPlaced++;
    if (c === 'r' && !mask[i]) cell.count = countAt(i, mask, width, height);
    if (ended) {
      if (mask[i]) cell.hazard = true;
      if (i === state.explodedIndex) cell.exploded = true;
      if (c === 'f' && !mask[i]) cell.wrongFlag = true;
    }
    cells[i] = cell;
  }
  return { width, height, hazardCount: state.hazardCount, flagsPlaced, status, cells };
}
