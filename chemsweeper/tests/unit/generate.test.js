import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateLayout, attemptSeed } from '../../src/solver/generate.js';
import { canSolve } from '../../src/solver/solver.js';
import { newGame, reduce, neighbors, DIFFICULTIES } from '../../src/engine/game.js';
import { createRng } from '../../src/engine/rng.js';

function assertLayout(r, { width, height, hazards, firstIndex }) {
  assert.equal(r.ok, true);
  assert.equal(r.hazards.length, hazards);
  assert.equal(new Set(r.hazards).size, hazards);
  assert.deepEqual(r.hazards, [...r.hazards].sort((a, b) => a - b));
  for (const h of r.hazards) assert.ok(Number.isInteger(h) && h >= 0 && h < width * height);
  assert.ok(!r.hazards.includes(firstIndex));
  if (width * height - 9 >= hazards) for (const j of neighbors(firstIndex, width, height)) assert.ok(!r.hazards.includes(j));
}

test('classic: one attempt, unverified, identical to the engine placement', () => {
  const rng = createRng(1);
  for (let k = 0; k < 50; k++) {
    const width = 5 + rng.int(26);
    const height = 5 + rng.int(20);
    const hazards = 1 + rng.int(width * height - 9);
    const firstIndex = rng.int(width * height);
    const seed = rng.int(2 ** 32);
    const r = generateLayout({ width, height, hazards, firstIndex, seed, noGuess: false });
    assertLayout(r, { width, height, hazards, firstIndex });
    assert.equal(r.verified, false);
    assert.equal(r.attempts, 1);
    const game = reduce(newGame({ width, height, hazards, seed }), { type: 'reveal', index: firstIndex }).state;
    assert.deepEqual(r.hazards, game.hazards);
  }
});

test('impossible parameters are rejected', () => {
  for (const p of [
    { width: 5, height: 5, hazards: 25, firstIndex: 0 },
    { width: 5, height: 5, hazards: 0, firstIndex: 0 },
    { width: 5, height: 5, hazards: 3, firstIndex: 25 },
    { width: 0, height: 5, hazards: 3, firstIndex: 0 },
  ]) {
    assert.deepEqual(generateLayout({ ...p, seed: 1, noGuess: true }), { ok: false, reason: 'impossible', attempts: 0 });
  }
});

test('no-guess: layouts for every difficulty are verified by an independent canSolve call', () => {
  let clock = 0;
  const now = () => clock;
  for (const [name, d] of Object.entries(DIFFICULTIES)) {
    for (let s = 0; s < 6; s++) {
      const firstIndex = (s * 37) % (d.width * d.height);
      const r = generateLayout({ ...d, firstIndex, seed: 1000 + s, noGuess: true, now, maxAttempts: 400 });
      assert.equal(r.ok, true, `${name} seed ${s}`);
      assertLayout(r, { ...d, firstIndex });
      assert.equal(r.verified, true);
      assert.ok(r.attempts >= 1 && r.attempts <= 400);
      assert.equal(canSolve({ width: d.width, height: d.height, hazards: r.hazards, firstIndex }).solved, true);
    }
  }
});

test('no-guess is reproducible for the same seed', () => {
  const p = { width: 16, height: 16, hazards: 40, firstIndex: 100, seed: 4242, noGuess: true };
  assert.deepEqual(generateLayout(p), generateLayout(p));
});

test('never returns ok:true with verified:false when noGuess is requested (property)', () => {
  const rng = createRng(77);
  for (let k = 0; k < 60; k++) {
    const width = 5 + rng.int(12);
    const height = 5 + rng.int(8);
    const hazards = 1 + rng.int(Math.floor(width * height * 0.3));
    const firstIndex = rng.int(width * height);
    const r = generateLayout({ width, height, hazards, firstIndex, seed: rng.int(1e9), noGuess: true, maxAttempts: 3 });
    assert.ok(r.attempts <= 3);
    if (r.ok) {
      assert.equal(r.verified, true);
      assertLayout(r, { width, height, hazards, firstIndex });
      assert.equal(canSolve({ width, height, hazards: r.hazards, firstIndex }).solved, true);
    } else {
      assert.equal(r.reason, 'budget');
    }
  }
});

test('respects the attempt cap on hopeless boards', () => {
  // Very dense: almost never solvable without guessing.
  const r = generateLayout({ width: 9, height: 9, hazards: 50, firstIndex: 40, seed: 5, noGuess: true, maxAttempts: 25 });
  assert.ok(r.attempts <= 25);
  if (!r.ok) assert.deepEqual(r, { ok: false, reason: 'budget', attempts: 25 });
});

test('respects the injected time budget', () => {
  // Fake clock: every call to now() advances 100 ms. Budget 450 ms -> only a few checks.
  let clock = 0;
  let calls = 0;
  const now = () => {
    calls++;
    clock += 100;
    return clock;
  };
  const r = generateLayout({ width: 9, height: 9, hazards: 50, firstIndex: 40, seed: 5, noGuess: true, timeBudgetMs: 450, now });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'budget');
  assert.ok(r.attempts <= 4, `attempts ${r.attempts}`);
  assert.ok(calls <= 6);
  // zero budget: no attempt at all
  const z = generateLayout({ width: 30, height: 16, hazards: 99, firstIndex: 0, seed: 5, noGuess: true, timeBudgetMs: 0, now: () => 7 });
  assert.deepEqual(z, { ok: false, reason: 'budget', attempts: 0 });
});

test('real-clock budget: advanced no-guess finishes inside the budget', () => {
  const budget = 1500;
  for (let s = 0; s < 3; s++) {
    const t0 = performance.now();
    const r = generateLayout({ width: 30, height: 16, hazards: 99, firstIndex: 0, seed: 900 + s, noGuess: true, timeBudgetMs: budget, now: () => performance.now() });
    const ms = performance.now() - t0;
    // One canSolve check can overrun the deadline slightly, never by much.
    assert.ok(ms < budget + 500, `took ${ms}ms`);
    if (r.ok) assert.equal(r.verified, true);
  }
});

test('attemptSeed derives distinct seeds from the base seed', () => {
  assert.equal(attemptSeed(123, 0), 123);
  const seen = new Set();
  for (let k = 0; k < 500; k++) seen.add(attemptSeed(123, k));
  assert.equal(seen.size, 500);
  assert.equal(attemptSeed(123, 7), attemptSeed(123, 7));
});
