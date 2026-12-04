import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DIFFICULTIES,
  LIMITS,
  validateConfig,
  newGame,
  applyLayout,
  reduce,
  playerView,
  neighbors,
  placeHazards,
} from '../../src/engine/game.js';
import { createRng } from '../../src/engine/rng.js';

function deepFreeze(o) {
  if (o && typeof o === 'object') {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

/** Game with a fixed layout (no-guess style), status 'playing', nothing revealed. */
function withLayout(width, height, hazards, firstIndex = null) {
  const n = width * height;
  let first = firstIndex;
  if (first === null) for (first = 0; hazards.includes(first); first++);
  assert.ok(first < n);
  const s = newGame({ width, height, hazards: hazards.length, seed: 1 });
  return applyLayout(s, { hazards, firstIndex: first, verified: false });
}

function act(state, action) {
  return reduce(state, action);
}

function countsFor(width, height, hazards) {
  const set = new Set(hazards);
  return Array.from({ length: width * height }, (_, i) => neighbors(i, width, height).filter((j) => set.has(j)).length);
}

test('DIFFICULTIES and LIMITS match the contract', () => {
  assert.deepEqual(DIFFICULTIES.introductory, { width: 9, height: 9, hazards: 10 });
  assert.deepEqual(DIFFICULTIES.intermediate, { width: 16, height: 16, hazards: 40 });
  assert.deepEqual(DIFFICULTIES.advanced, { width: 30, height: 16, hazards: 99 });
  assert.equal(LIMITS.minSize, 5);
  assert.equal(LIMITS.maxWidth, 30);
  assert.equal(LIMITS.maxHeight, 24);
});

test('validateConfig accepts the presets and enforces limits', () => {
  for (const d of Object.values(DIFFICULTIES)) assert.equal(validateConfig(d).ok, true);
  assert.equal(validateConfig({ width: 5, height: 5, hazards: 16 }).ok, true);
  assert.equal(validateConfig({ width: 30, height: 24, hazards: 711 }).ok, true);
  const bad = [
    { width: 4, height: 9, hazards: 5 },
    { width: 9, height: 4, hazards: 5 },
    { width: 31, height: 9, hazards: 5 },
    { width: 9, height: 25, hazards: 5 },
    { width: 9, height: 9, hazards: 0 },
    { width: 9, height: 9, hazards: 73 },
    { width: 5, height: 5, hazards: 17 },
    { width: 9.5, height: 9, hazards: 10 },
    { width: '9', height: 9, hazards: 10 },
    {},
  ];
  for (const c of bad) {
    const r = validateConfig(c);
    assert.equal(r.ok, false, JSON.stringify(c));
    assert.equal(typeof r.error, 'string');
    assert.ok(r.error.length > 10);
  }
  assert.deepEqual(validateConfig({ width: 9, height: 9, hazards: 72 }), { ok: true, config: { width: 9, height: 9, hazards: 72 } });
});

test('newGame builds a ready state with no hazards and rejects bad configs', () => {
  const s = newGame({ width: 16, height: 16, hazards: 40, seed: 5 });
  assert.equal(s.status, 'ready');
  assert.equal(s.hazards, null);
  assert.equal(s.cells.length, 256);
  assert.match(s.cells, /^h+$/);
  assert.equal(s.v, 1);
  assert.equal(s.verified, false);
  assert.equal(JSON.parse(JSON.stringify(s)).cells, s.cells);
  assert.throws(() => newGame({ width: 3, height: 3, hazards: 1, seed: 1 }));
});

test('neighbors handles corners, edges and the middle', () => {
  const w = 5;
  const h = 4;
  const sorted = (a) => [...a].sort((x, y) => x - y);
  assert.deepEqual(sorted(neighbors(0, w, h)), [1, 5, 6]);
  assert.deepEqual(sorted(neighbors(4, w, h)), [3, 8, 9]);
  assert.deepEqual(sorted(neighbors(15, w, h)), [10, 11, 16]);
  assert.deepEqual(sorted(neighbors(19, w, h)), [13, 14, 18]);
  assert.deepEqual(sorted(neighbors(2, w, h)), [1, 3, 6, 7, 8]);
  assert.deepEqual(sorted(neighbors(5, w, h)), [0, 1, 6, 10, 11]);
  assert.deepEqual(sorted(neighbors(7, w, h)), [1, 2, 3, 6, 8, 11, 12, 13]);
});

test('first reveal places exact hazard count with first click and neighbours safe (property)', () => {
  const rng = createRng(31337);
  for (let k = 0; k < 300; k++) {
    const width = 5 + rng.int(26);
    const height = 5 + rng.int(20);
    const n = width * height;
    const hazards = 1 + rng.int(n - 9);
    const first = rng.int(n);
    const s0 = newGame({ width, height, hazards, seed: rng.int(1e9) });
    const { state } = reduce(s0, { type: 'reveal', index: first });
    assert.equal(state.hazards.length, hazards);
    assert.equal(new Set(state.hazards).size, hazards);
    assert.deepEqual(state.hazards, [...state.hazards].sort((a, b) => a - b));
    for (const h of state.hazards) assert.ok(h >= 0 && h < n);
    assert.ok(!state.hazards.includes(first));
    for (const j of neighbors(first, width, height)) assert.ok(!state.hazards.includes(j), 'neighbour is safe');
    assert.equal(state.firstIndex, first);
    assert.notEqual(state.status, 'lost');
    assert.equal(state.cells.length, n);
  }
});

test('placement with more hazards than cells-9 still keeps the first tile safe', () => {
  for (let seed = 0; seed < 50; seed++) {
    const hz = placeHazards({ width: 5, height: 5, hazards: 20, firstIndex: 12, rng: createRng(seed) });
    assert.equal(hz.length, 20);
    assert.ok(!hz.includes(12));
  }
  // corner first click: only 3 neighbours, still all safe
  for (let seed = 0; seed < 50; seed++) {
    const hz = placeHazards({ width: 9, height: 9, hazards: 72, firstIndex: 0, rng: createRng(seed) });
    for (const i of [0, 1, 9, 10]) assert.ok(!hz.includes(i));
  }
});

test('same seed and first click reproduce the same board', () => {
  const a = reduce(newGame({ width: 30, height: 16, hazards: 99, seed: 777 }), { type: 'reveal', index: 100 }).state;
  const b = reduce(newGame({ width: 30, height: 16, hazards: 99, seed: 777 }), { type: 'reveal', index: 100 }).state;
  const c = reduce(newGame({ width: 30, height: 16, hazards: 99, seed: 778 }), { type: 'reveal', index: 100 }).state;
  assert.deepEqual(a.hazards, b.hazards);
  assert.notDeepEqual(a.hazards, c.hazards);
});

test('revealed numbers match adjacent hazards (property)', () => {
  const rng = createRng(9);
  for (let k = 0; k < 60; k++) {
    const width = 5 + rng.int(26);
    const height = 5 + rng.int(20);
    const hazards = 1 + rng.int(Math.floor((width * height) / 4));
    let s = reduce(newGame({ width, height, hazards, seed: k }), { type: 'reveal', index: rng.int(width * height) }).state;
    const counts = countsFor(width, height, s.hazards);
    const set = new Set(s.hazards);
    // reveal some more safe tiles
    for (let t = 0; t < 20 && s.status === 'playing'; t++) {
      const i = rng.int(width * height);
      if (!set.has(i) && s.cells[i] === 'h') s = reduce(s, { type: 'reveal', index: i }).state;
    }
    for (const cell of playerView(s).cells) {
      if (cell.state === 'revealed' && !set.has(cell.i)) assert.equal(cell.count, counts[cell.i]);
      if (cell.state !== 'revealed') assert.equal(cell.count, undefined);
    }
  }
});

test('flood fill opens zeros and their borders but never flagged tiles', () => {
  // 6x5 board, single hazard in the bottom-right corner.
  const s = withLayout(6, 5, [29], 0);
  const flagged = reduce(s, { type: 'flag', index: 14 }).state;
  const { state, events } = reduce(flagged, { type: 'reveal', index: 0 });
  assert.equal(events[0].type, 'revealed');
  assert.equal(state.cells[14], 'f');
  assert.equal(state.cells[29], 'h');
  // everything but the hazard and the flagged tile is revealed
  for (let i = 0; i < 30; i++) if (i !== 29 && i !== 14) assert.equal(state.cells[i], 'r', `cell ${i}`);
  assert.equal(new Set(events[0].indices).size, events[0].indices.length);
  assert.equal(events[0].indices.length, 28);
  assert.equal(state.status, 'playing'); // flagged safe tile still hidden
  const won = reduce(reduce(state, { type: 'flag', index: 14 }).state, { type: 'reveal', index: 14 });
  assert.equal(won.state.status, 'won');
});

test('revealing a number does not flood', () => {
  const s = withLayout(5, 5, [0], 12);
  const { state, events } = reduce(s, { type: 'reveal', index: 6 });
  assert.deepEqual(events, [{ type: 'revealed', indices: [6] }]);
  assert.equal(playerView(state).cells[6].count, 1);
});

test('large 30x24 board reveals instantly (iterative flood fill)', () => {
  const s = withLayout(30, 24, [719], 0);
  const t0 = performance.now();
  const { state, events } = reduce(s, { type: 'reveal', index: 0 });
  const ms = performance.now() - t0;
  assert.equal(state.status, 'won');
  assert.equal(events[0].indices.length, 719);
  assert.ok(ms < 100, `took ${ms}ms`);
  const t1 = performance.now();
  const big = reduce(newGame({ width: 30, height: 24, hazards: 10, seed: 3 }), { type: 'reveal', index: 360 });
  assert.ok(performance.now() - t1 < 100);
  assert.ok(big.events[0].indices.length > 100);
});

test('flag toggles hidden <-> flagged and does nothing on revealed tiles', () => {
  let s = withLayout(5, 5, [24], 0);
  let r = reduce(s, { type: 'flag', index: 3 });
  assert.deepEqual(r.events, [{ type: 'flagged', index: 3, on: true }]);
  assert.equal(r.state.cells[3], 'f');
  assert.equal(playerView(r.state).flagsPlaced, 1);
  r = reduce(r.state, { type: 'flag', index: 3 });
  assert.deepEqual(r.events, [{ type: 'flagged', index: 3, on: false }]);
  assert.equal(r.state.cells[3], 'h');
  s = reduce(r.state, { type: 'reveal', index: 6 }).state;
  r = reduce(s, { type: 'flag', index: 6 });
  assert.equal(r.events[0].type, 'noop');
  assert.equal(r.state, s);
});

test('flags block reveals', () => {
  const s = reduce(withLayout(5, 5, [24], 0), { type: 'flag', index: 7 }).state;
  const r = reduce(s, { type: 'reveal', index: 7 });
  assert.deepEqual(r.events, [{ type: 'noop', reason: 'flagged' }]);
  assert.equal(r.state.cells[7], 'f');
});

test('chord with correct flags reveals the other neighbours', () => {
  // hazard at 0; reveal 6 (count 1), flag 0, chord 6.
  let s = withLayout(5, 5, [0], 24);
  s = reduce(s, { type: 'reveal', index: 6 }).state;
  let r = reduce(s, { type: 'chord', index: 6 });
  assert.equal(r.events[0].type, 'noop', 'no flags yet: chord does nothing');
  s = reduce(s, { type: 'flag', index: 0 }).state;
  r = reduce(s, { type: 'chord', index: 6 });
  assert.equal(r.events[0].type, 'revealed');
  for (const j of [1, 2, 5, 7, 10, 11, 12]) assert.equal(r.state.cells[j], 'r');
  assert.equal(r.state.status, 'won'); // the zeros flood the rest
  assert.deepEqual(r.events.at(-1), { type: 'won' });
});

test('chord with an incorrect flag loses', () => {
  let s = withLayout(5, 5, [0], 24);
  s = reduce(s, { type: 'reveal', index: 6 }).state;
  s = reduce(s, { type: 'flag', index: 2 }).state; // wrong flag
  const r = reduce(s, { type: 'chord', index: 6 });
  assert.equal(r.state.status, 'lost');
  assert.equal(r.state.explodedIndex, 0);
  assert.deepEqual(r.events.at(-1), { type: 'lost', index: 0 });
  const v = playerView(r.state);
  assert.equal(v.cells[0].exploded, true);
  assert.equal(v.cells[0].hazard, true);
  assert.equal(v.cells[2].wrongFlag, true);
});

test('revealing a hazard loses; revealing all safe tiles wins and auto-flags hazards', () => {
  const s = withLayout(5, 5, [4, 20], 12);
  const lost = reduce(s, { type: 'reveal', index: 4 });
  assert.equal(lost.state.status, 'lost');
  assert.deepEqual(lost.events, [{ type: 'lost', index: 4 }]);

  // a wall of hazards stops the flood, so the rest is revealed one tile at a time
  const t = withLayout(5, 5, [3, 8, 13, 18, 23], 0);
  let st = reduce(t, { type: 'reveal', index: 0 }).state;
  assert.equal(st.status, 'playing');
  let last;
  for (let i = 0; i < 25 && st.status === 'playing'; i++) {
    if (t.hazards.includes(i) || st.cells[i] === 'r') continue;
    last = reduce(st, { type: 'reveal', index: i });
    st = last.state;
  }
  assert.equal(st.status, 'won');
  assert.deepEqual(last.events.at(-1), { type: 'won' });
  for (const h of t.hazards) assert.equal(st.cells[h], 'f');
  const quick = reduce(s, { type: 'reveal', index: 12 });
  assert.equal(quick.state.status, 'won');
  assert.equal(quick.state.cells[4], 'f');
  assert.equal(quick.state.cells[20], 'f');
});

test('no actions after the game ends except restart', () => {
  const s = withLayout(5, 5, [4], 12);
  const lost = reduce(s, { type: 'reveal', index: 4 }).state;
  for (const a of [
    { type: 'reveal', index: 12 },
    { type: 'flag', index: 1 },
    { type: 'chord', index: 4 },
    { type: 'assist', kind: 'shield' },
    { type: 'assist', kind: 'probe', index: 1 },
    { type: 'assist', kind: 'reveal-safe', index: 1 },
  ]) {
    const r = reduce(lost, a);
    assert.equal(r.state, lost);
    assert.deepEqual(r.events, [{ type: 'noop', reason: 'game-over' }]);
  }
  const won = reduce(s, { type: 'reveal', index: 12 }).state;
  assert.equal(won.status, 'won');
  assert.equal(reduce(won, { type: 'flag', index: 4 }).events[0].type, 'noop');
});

test('restart keeps the layout and hides everything', () => {
  let s = reduce(newGame({ width: 9, height: 9, hazards: 10, seed: 11 }), { type: 'reveal', index: 40 }).state;
  const hz = s.hazards;
  s = reduce(s, { type: 'flag', index: hz[0] }).state;
  s = reduce(s, { type: 'reveal', index: hz[1] }).state;
  assert.equal(s.status, 'lost');
  const r = reduce(s, { type: 'restart' });
  assert.equal(r.state.status, 'playing');
  assert.deepEqual(r.state.hazards, hz);
  assert.match(r.state.cells, /^h+$/);
  assert.equal(r.state.explodedIndex, null);
  assert.equal(r.state.moves, 0);
  // restart on a fresh game stays ready
  assert.equal(reduce(newGame({ width: 9, height: 9, hazards: 10, seed: 1 }), { type: 'restart' }).state.status, 'ready');
});

test('reduce never mutates its input', () => {
  const rng = createRng(5);
  let s = deepFreeze(newGame({ width: 16, height: 16, hazards: 40, seed: 5 }));
  const actions = [];
  for (let k = 0; k < 300; k++) {
    const i = rng.int(256);
    const kind = rng.int(10);
    actions.push(
      kind < 5
        ? { type: 'reveal', index: i }
        : kind < 8
          ? { type: 'flag', index: i }
          : kind < 9
            ? { type: 'chord', index: i }
            : { type: 'restart' },
    );
  }
  for (const a of actions) {
    const before = JSON.stringify(s);
    const r = reduce(s, a);
    assert.equal(JSON.stringify(s), before);
    s = deepFreeze(r.state);
  }
});

test('playerView never exposes hazards before the game ends', () => {
  const rng = createRng(77);
  for (let k = 0; k < 40; k++) {
    let s = reduce(newGame({ width: 16, height: 16, hazards: 40, seed: k }), { type: 'reveal', index: rng.int(256) }).state;
    const set = new Set(s.hazards);
    for (let t = 0; t < 30 && s.status === 'playing'; t++) {
      const i = rng.int(256);
      s = reduce(s, set.has(i) ? { type: 'flag', index: i } : { type: 'reveal', index: i }).state;
      const view = playerView(s);
      const json = JSON.stringify(view);
      assert.ok(!json.includes('hazard"'), 'no hazard keys');
      assert.ok(!json.includes('exploded'));
      assert.ok(!json.includes('wrongFlag'));
      assert.ok(!('hazards' in view));
      for (const c of view.cells) {
        assert.deepEqual(Object.keys(c).sort(), c.state === 'revealed' ? ['count', 'i', 'state'] : ['i', 'state']);
      }
    }
  }
  // ready state too
  assert.ok(!JSON.stringify(playerView(newGame({ width: 9, height: 9, hazards: 10, seed: 1 }))).includes('hazard"'));
  // ...but they are shown once the game is over
  const s = withLayout(5, 5, [4], 12);
  const lost = reduce(s, { type: 'reveal', index: 4 }).state;
  assert.equal(playerView(lost).cells[4].hazard, true);
});

test('applyLayout validates the layout', () => {
  const s = newGame({ width: 5, height: 5, hazards: 2, seed: 1 });
  assert.throws(() => applyLayout(s, { hazards: [1], firstIndex: 0 }));
  assert.throws(() => applyLayout(s, { hazards: [1, 1], firstIndex: 0 }));
  assert.throws(() => applyLayout(s, { hazards: [1, 25], firstIndex: 0 }));
  assert.throws(() => applyLayout(s, { hazards: [1, 2], firstIndex: 1 }));
  const ok = applyLayout(s, { hazards: [3, 1], firstIndex: 12, verified: true });
  assert.deepEqual(ok.hazards, [1, 3]);
  assert.equal(ok.verified, true);
  assert.equal(ok.status, 'playing');
  assert.equal(s.hazards, null, 'input untouched');
});

test('assist: shield absorbs one hazard reveal and marks assisted', () => {
  let s = withLayout(5, 5, [4, 20], 12);
  let r = reduce(s, { type: 'assist', kind: 'shield' });
  assert.equal(r.state.shieldArmed, true);
  assert.equal(r.state.assisted, true);
  assert.equal(reduce(r.state, { type: 'assist', kind: 'shield' }).events[0].type, 'noop');
  r = reduce(r.state, { type: 'reveal', index: 4 });
  assert.deepEqual(r.events, [{ type: 'shielded', index: 4 }]);
  assert.equal(r.state.status, 'playing');
  assert.equal(r.state.cells[4], 'f');
  assert.equal(r.state.shieldArmed, false);
  r = reduce(r.state, { type: 'reveal', index: 20 });
  assert.equal(r.state.status, 'lost');
});

test('assist: probe reports hazard status without revealing', () => {
  const s = withLayout(5, 5, [4], 12);
  let r = reduce(s, { type: 'assist', kind: 'probe', index: 4 });
  assert.deepEqual(r.events, [{ type: 'probe', index: 4, hazard: true }]);
  assert.equal(r.state.assisted, true);
  assert.equal(r.state.cells, s.cells);
  r = reduce(s, { type: 'assist', kind: 'probe', index: 3 });
  assert.deepEqual(r.events, [{ type: 'probe', index: 3, hazard: false }]);
  assert.equal(reduce(newGame({ width: 5, height: 5, hazards: 1, seed: 1 }), { type: 'assist', kind: 'probe', index: 3 }).events[0].type, 'noop');
});

test('assist: reveal-safe only reveals tiles proven safe from the player view', () => {
  // 5x5, hazard at 0. Reveal 6 (count 1) and 2,7,12 etc via a second reveal.
  let s = withLayout(5, 5, [0], 24);
  s = reduce(s, { type: 'reveal', index: 6 }).state;
  // Nothing proven yet from a lone 1 with 8 hidden neighbours.
  let r = reduce(s, { type: 'assist', kind: 'reveal-safe', index: 1 });
  assert.deepEqual(r.events, [{ type: 'noop', reason: 'not-proven-safe' }]);
  assert.equal(r.state.assisted, false);
  // Far-away tiles are proven safe by counting: the lone 1 holds the only hazard.
  r = reduce(s, { type: 'assist', kind: 'reveal-safe', index: 4 });
  assert.equal(r.events[0].type, 'revealed');
  assert.equal(r.state.assisted, true);
  // Wall of hazards in column 2: revealing the left side proves the right side safe.
  let w = withLayout(5, 5, [2, 7, 12, 17, 22], 0);
  w = reduce(w, { type: 'reveal', index: 0 }).state;
  assert.equal(w.cells[4], 'h');
  r = reduce(w, { type: 'assist', kind: 'reveal-safe', index: 4 });
  assert.equal(r.events[0].type, 'revealed');
  assert.ok(r.events[0].indices.includes(4));
  // A flagged-but-safe tile that is proven safe gets revealed too.
  const wf = reduce(w, { type: 'flag', index: 9 }).state;
  r = reduce(wf, { type: 'assist', kind: 'reveal-safe', index: 9 });
  assert.equal(r.state.cells[9], 'r');
  assert.equal(reduce(w, { type: 'assist', kind: 'reveal-safe', index: 2 }).events[0].reason, 'not-proven-safe');
  assert.equal(reduce(s, { type: 'assist', kind: 'reveal-safe', index: 0 }).events[0].reason, 'not-proven-safe');
});

test('unknown actions are noops and out-of-bounds indices are rejected', () => {
  const s = withLayout(5, 5, [0], 24);
  assert.equal(reduce(s, { type: 'dance' }).events[0].type, 'noop');
  assert.equal(reduce(s, { type: 'reveal', index: 25 }).events[0].reason, 'out-of-bounds');
  assert.equal(reduce(s, { type: 'reveal', index: -1 }).events[0].reason, 'out-of-bounds');
  assert.equal(reduce(s, { type: 'flag', index: 1.5 }).events[0].reason, 'out-of-bounds');
});
