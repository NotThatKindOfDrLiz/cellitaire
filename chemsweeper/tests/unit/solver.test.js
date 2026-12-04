import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deduce, canSolve } from '../../src/solver/solver.js';
import { newGame, applyLayout, reduce, playerView, placeHazards, neighbors } from '../../src/engine/game.js';
import { createRng } from '../../src/engine/rng.js';

const TECHNIQUES = ['single', 'subset', 'global', 'exhaustive'];

/**
 * Build a view from rows of characters: '.' hidden, 'F' flagged, '0'-'8' revealed number.
 */
function viewFrom(rows, hazardCount) {
  const height = rows.length;
  const width = rows[0].length;
  const cells = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ch = rows[y][x];
      const i = y * width + x;
      if (ch === '.') cells.push({ i, state: 'hidden' });
      else if (ch === 'F') cells.push({ i, state: 'flagged' });
      else cells.push({ i, state: 'revealed', count: Number(ch) });
    }
  }
  return { width, height, hazardCount, flagsPlaced: 0, status: 'playing', cells };
}

function checkReasons(view, d) {
  const proven = new Set([...d.safe, ...d.hazards]);
  assert.equal(d.reasons.length, proven.size, 'one reason per deduction');
  for (const r of d.reasons) {
    assert.ok(proven.has(r.index));
    assert.ok(TECHNIQUES.includes(r.technique));
    assert.ok(r.verdict === 'safe' ? d.safe.includes(r.index) : d.hazards.includes(r.index));
    assert.equal(typeof r.text, 'string');
    assert.ok(r.text.length > 20 && /[.]$/.test(r.text), r.text);
    for (const c of r.from) assert.equal(view.cells[c].state, 'revealed', 'clues are revealed tiles');
    assert.notEqual(view.cells[r.index].state, 'revealed');
  }
}

test('single: a 1 with one hidden neighbour', () => {
  const view = viewFrom(['1.'], 1);
  const d = deduce(view, { totalHazards: 1, techniques: ['single'] });
  assert.deepEqual(d.hazards, [1]);
  assert.deepEqual(d.safe, []);
  assert.equal(d.reasons[0].technique, 'single');
  assert.deepEqual(d.reasons[0].from, [0]);
  assert.equal(d.reasons[0].text, 'This 1 has only one hidden neighbour left, so that tile must be a hazard.');
});

test('single: a 2 touching two marked hazards (flags trusted)', () => {
  const view = viewFrom(['FF.', '2..'], 2);
  const d = deduce(view, { totalHazards: 2, techniques: ['single'], trustFlags: true });
  assert.deepEqual(d.safe, [4]);
  assert.equal(d.reasons[0].text, 'This 2 already touches two marked hazards, so its other hidden neighbours are safe.');
  // Untrusted (default): the flags prove nothing on their own.
  const u = deduce(view, { totalHazards: 2, techniques: ['single'] });
  assert.deepEqual(u.safe, []);
});

test('single chains: proven hazards are reused, and flags are only trusted once proven', () => {
  // 1 at (0,0) sees only (1,0)... build a 3x2: row0 "1F.", row1 "11."
  // (0,0)=1 neighbours: (1,0),(0,1),(1,1): (0,1),(1,1) revealed so (1,0) is the hazard.
  const view = viewFrom(['1F.', '11.'], 1);
  const d = deduce(view, { totalHazards: 5, techniques: ['single'] });
  assert.ok(d.hazards.includes(1), 'flag confirmed');
  assert.ok(d.safe.includes(2) && d.safe.includes(5));
  const r = d.reasons.find((x) => x.index === 2);
  assert.match(r.text, /marked hazard/);
  checkReasons(view, d);
});

test('wrong flags are detected, not trusted', () => {
  // The 1 at (0,0) has only (1,0) hidden; the flag at (1,1)... is next to a 0 so it is wrong.
  const view = viewFrom(['0F', '00'], 1);
  const d = deduce(view, { totalHazards: 1 });
  assert.deepEqual(d.safe, [1]);
  assert.match(d.reasons[0].text, /flag on this tile is wrong/);
});

test('subset: shared neighbours settle the third tile', () => {
  // column of 1s next to a hidden column: top 1 sees two tiles, middle 1 sees all three.
  const view = viewFrom(['01.', '01.', '01.'], 1);
  const singleOnly = deduce(view, { totalHazards: 1, techniques: ['single'] });
  assert.deepEqual(singleOnly.safe, []);
  const d = deduce(view, { totalHazards: 1, techniques: ['single', 'subset'] });
  assert.deepEqual([...d.safe].sort((a, b) => a - b), [2, 8]);
  assert.deepEqual(d.hazards, [5]);
  const sub = d.reasons.find((r) => r.technique === 'subset');
  assert.match(sub.text, /^Every hidden tile next to the 1 at row \d, column 2 is also next to the 1 at row 2, column 2\./);
  checkReasons(view, d);
});

test('subset: hazard direction (a 1 inside a 2)', () => {
  // row1: 1 at (0,1) sees (0,0),(1,0); 2 at (1,1) sees (0,0),(1,0),(2,0)
  const view = viewFrom(['...', '121', '000'], 2);
  const d = deduce(view, { totalHazards: 2, techniques: ['single', 'subset'] });
  assert.deepEqual([...d.hazards].sort((a, b) => a - b), [0, 2]);
  assert.deepEqual(d.safe, [1]);
  checkReasons(view, d);
});

test('exhaustive alone solves a 1-2-1 pattern', () => {
  const view = viewFrom(['...', '121', '000'], 2);
  const d = deduce(view, { totalHazards: 2, techniques: ['exhaustive'] });
  assert.deepEqual([...d.hazards].sort((a, b) => a - b), [0, 2]);
  assert.deepEqual(d.safe, [1]);
  for (const r of d.reasons) {
    assert.equal(r.technique, 'exhaustive');
    assert.deepEqual(r.from, [3, 4, 5]);
    assert.match(r.text, /^Checking every possible way/);
  }
});

test('global: all hazards found means everything else is safe', () => {
  const view = viewFrom(['1F...', '11...', '.....'], 1);
  const d = deduce(view, { totalHazards: 1, techniques: ['single', 'global'] });
  assert.ok(d.hazards.includes(1));
  for (const i of [2, 3, 4, 7, 8, 9, 10, 11, 12, 13, 14]) assert.ok(d.safe.includes(i), `cell ${i}`);
  assert.ok(d.reasons.some((r) => r.technique === 'global' && /The only hazard is already accounted for/.test(r.text)));
});

test('global: hazards left equals hidden tiles left', () => {
  const view = viewFrom(['22.', '22.', '...'], 5);
  const d = deduce(view, { totalHazards: 5, techniques: ['global'] });
  assert.deepEqual([...d.hazards].sort((a, b) => a - b), [2, 5, 6, 7, 8]);
  assert.equal(d.reasons[0].technique, 'global');
});

test('global with frontier counting: interior tiles safe when the numbers use every hazard', () => {
  // A lone revealed 1 on a big board with 1 hazard: the tiles far away are safe.
  const rows = ['.....', '.1...', '.....', '.....', '.....'];
  const d = deduce(viewFrom(rows, 1), { totalHazards: 1 });
  const nb = new Set(neighbors(6, 5, 5));
  for (let i = 0; i < 25; i++) {
    if (i === 6) continue;
    if (nb.has(i)) assert.ok(!d.safe.includes(i));
    else assert.ok(d.safe.includes(i), `interior ${i}`);
  }
  // without 'global' the solver cannot use the count
  assert.deepEqual(deduce(viewFrom(rows, 1), { totalHazards: 1, techniques: ['single', 'subset', 'exhaustive'] }).safe, []);
});

test('techniques option restricts what is used', () => {
  const view = viewFrom(['...', '121', '000'], 2);
  assert.deepEqual(deduce(view, { totalHazards: 2, techniques: ['single'] }).reasons, []);
  assert.deepEqual(deduce(view, { totalHazards: 2, techniques: [] }).reasons, []);
});

test('deduce does not modify the view', () => {
  const view = viewFrom(['...', '121', '000'], 2);
  const before = JSON.stringify(view);
  deduce(view, { totalHazards: 2 });
  assert.equal(JSON.stringify(view), before);
});

/** Random partial game state built with knowledge of the truth (test-side only). */
function randomPartial(rng, { wrongFlags }) {
  const width = 5 + rng.int(14);
  const height = 5 + rng.int(10);
  const n = width * height;
  const hazards = 1 + rng.int(Math.floor(n * 0.25));
  const first = rng.int(n);
  let s = reduce(newGame({ width, height, hazards, seed: rng.int(2 ** 31) }), { type: 'reveal', index: first }).state;
  const set = new Set(s.hazards);
  const extra = rng.int(12);
  for (let t = 0; t < extra && s.status === 'playing'; t++) {
    const i = rng.int(n);
    if (!set.has(i) && s.cells[i] === 'h') s = reduce(s, { type: 'reveal', index: i }).state;
  }
  const flags = rng.int(6);
  for (let t = 0; t < flags && s.status === 'playing'; t++) {
    const i = rng.int(n);
    if (s.cells[i] !== 'h') continue;
    if (set.has(i) || wrongFlags) s = reduce(s, { type: 'flag', index: i }).state;
  }
  return { s, set };
}

test('solver soundness (property): every deduction is true, flags untrusted, wrong flags present', () => {
  const rng = createRng(20261203);
  let deductions = 0;
  for (let k = 0; k < 400; k++) {
    const { s, set } = randomPartial(rng, { wrongFlags: true });
    if (s.status !== 'playing') continue;
    const view = playerView(s);
    const d = deduce(view, { totalHazards: s.hazardCount });
    for (const i of d.safe) assert.ok(!set.has(i), `deduced safe ${i} is a hazard (case ${k})`);
    for (const i of d.hazards) assert.ok(set.has(i), `deduced hazard ${i} is safe (case ${k})`);
    checkReasons(view, d);
    deductions += d.reasons.length;
  }
  assert.ok(deductions > 1000, `exercised ${deductions} deductions`);
});

test('solver soundness (property): trusted flags when every flag is correct', () => {
  const rng = createRng(42);
  const seen = new Set();
  for (let k = 0; k < 400; k++) {
    const { s, set } = randomPartial(rng, { wrongFlags: false });
    if (s.status !== 'playing') continue;
    const view = playerView(s);
    const d = deduce(view, { totalHazards: s.hazardCount, trustFlags: true });
    for (const i of d.safe) assert.ok(!set.has(i));
    for (const i of d.hazards) assert.ok(set.has(i));
    for (const r of d.reasons) seen.add(r.technique);
  }
  for (const t of TECHNIQUES) assert.ok(seen.has(t), `technique ${t} exercised`);
});

test('solver soundness (property): each technique alone is sound', () => {
  const rng = createRng(7);
  for (const t of TECHNIQUES) {
    for (let k = 0; k < 120; k++) {
      const { s, set } = randomPartial(rng, { wrongFlags: true });
      if (s.status !== 'playing') continue;
      const d = deduce(playerView(s), { totalHazards: s.hazardCount, techniques: [t] });
      for (const i of d.safe) assert.ok(!set.has(i));
      for (const i of d.hazards) assert.ok(set.has(i));
      for (const r of d.reasons) assert.equal(r.technique, t);
    }
  }
});

test('exhaustive is bounded on large, open frontiers', () => {
  // 30x24, one long revealed strip of 1s/2s with hidden tiles all around: a huge component.
  const rng = createRng(3);
  for (let k = 0; k < 5; k++) {
    const width = 30;
    const height = 24;
    const hz = placeHazards({ width, height, hazards: 150, firstIndex: 0, rng });
    const set = new Set(hz);
    const cells = [];
    for (let i = 0; i < width * height; i++) {
      const y = Math.floor(i / width);
      // reveal every safe tile on alternating rows -> many long interlocking constraints
      if (y % 3 === 1 && !set.has(i)) cells.push({ i, state: 'revealed', count: neighbors(i, width, height).filter((j) => set.has(j)).length });
      else cells.push({ i, state: 'hidden' });
    }
    const view = { width, height, hazardCount: 150, cells };
    const t0 = performance.now();
    const d = deduce(view, { totalHazards: 150 });
    const ms = performance.now() - t0;
    assert.ok(ms < 3000, `deduce took ${ms}ms`);
    for (const i of d.safe) assert.ok(!set.has(i));
    for (const i of d.hazards) assert.ok(set.has(i));
  }
});

/** Independent player: plays through the real engine, deciding only from deduce() on playerView. */
function playWithEngine(width, height, hazards, firstIndex) {
  let s = applyLayout(newGame({ width, height, hazards: hazards.length, seed: 1 }), { hazards, firstIndex, verified: false });
  s = reduce(s, { type: 'reveal', index: firstIndex }).state;
  while (s.status === 'playing') {
    const d = deduce(playerView(s), { totalHazards: hazards.length, trustFlags: true });
    for (const h of d.hazards) if (s.cells[h] === 'h') s = reduce(s, { type: 'flag', index: h }).state;
    const todo = d.safe.filter((i) => s.cells[i] !== 'r');
    if (todo.length === 0) break;
    for (const i of todo) if (s.status === 'playing' && s.cells[i] !== 'r') s = reduce(s, { type: 'reveal', index: i }).state;
  }
  return s.status;
}

test('canSolve agrees with an independent engine-driven player and never loses', () => {
  const rng = createRng(555);
  let solved = 0;
  const configs = [
    [9, 9, 10],
    [16, 16, 40],
    [30, 16, 99],
  ];
  for (let k = 0; k < 90; k++) {
    const [width, height, count] = configs[k % 3];
    const first = rng.int(width * height);
    const hz = placeHazards({ width, height, hazards: count, firstIndex: first, rng });
    const r = canSolve({ width, height, hazards: hz, firstIndex: first });
    assert.equal(r.lostAt, undefined, 'solver never walks into a hazard');
    const status = playWithEngine(width, height, hz, first);
    assert.notEqual(status, 'lost');
    assert.equal(r.solved, status === 'won', `case ${k}`);
    if (r.solved) solved++;
    else {
      assert.ok(r.stuckAt);
      assert.ok(!JSON.stringify(r.stuckAt).includes('hazard"'), 'stuck view shows no hazards');
    }
  }
  assert.ok(solved > 10 && solved < 90, `solved ${solved}`);
});

test('canSolve decisions do not depend on hidden hazards', () => {
  // Take stuck layouts, shuffle hazards among hidden tiles that touch no revealed tile.
  // The visible board is identical, so a fair player must get stuck at exactly the same view.
  const rng = createRng(99);
  let checked = 0;
  for (let k = 0; k < 200 && checked < 25; k++) {
    const width = 16;
    const height = 16;
    const first = rng.int(256);
    const hz = placeHazards({ width, height, hazards: 40, firstIndex: first, rng });
    const r = canSolve({ width, height, hazards: hz, firstIndex: first });
    if (r.solved) continue;
    const revealed = new Set(r.stuckAt.cells.filter((c) => c.state === 'revealed').map((c) => c.i));
    const far = [];
    for (let i = 0; i < 256; i++) {
      if (revealed.has(i)) continue;
      if (r.stuckAt.cells[i].state === 'flagged') continue;
      if (neighbors(i, width, height).some((j) => revealed.has(j))) continue;
      far.push(i);
    }
    const farHz = hz.filter((h) => far.includes(h));
    if (far.length < 2 || farHz.length === 0 || farHz.length === far.length) continue;
    const moved = rng.shuffle(far).slice(0, farHz.length);
    const hz2 = hz.filter((h) => !far.includes(h)).concat(moved).sort((a, b) => a - b);
    const r2 = canSolve({ width, height, hazards: hz2, firstIndex: first });
    assert.equal(r2.solved, false);
    assert.deepEqual(r2.stuckAt, r.stuckAt);
    assert.equal(r2.steps, r.steps);
    checked++;
  }
  assert.ok(checked >= 10, `checked ${checked}`);
});

test('canSolve: first tile on a hazard, trivial win, and corner start', () => {
  assert.equal(canSolve({ width: 5, height: 5, hazards: [0], firstIndex: 0 }).solved, false);
  const r = canSolve({ width: 5, height: 5, hazards: [0], firstIndex: 24 });
  assert.equal(r.solved, true);
  assert.equal(r.revealed, 24);
  // A 5x2 strip with one hazard in the left column: rows read  ? 1 0 0 0 / ? 1 0 0 0
  // whether the hazard is on top (index 0) or bottom (index 5) - a true 50/50.
  const a = canSolve({ width: 5, height: 2, hazards: [0], firstIndex: 4 });
  const b = canSolve({ width: 5, height: 2, hazards: [5], firstIndex: 4 });
  assert.equal(a.solved, false);
  assert.equal(b.solved, false);
  assert.deepEqual(a.stuckAt, b.stuckAt);
});
