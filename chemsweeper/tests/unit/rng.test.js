import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng, rngFromState, hashSeed } from '../../src/engine/rng.js';

test('same seed gives the same sequence', () => {
  const a = createRng(12345);
  const b = createRng(12345);
  for (let i = 0; i < 1000; i++) assert.equal(a.next(), b.next());
});

test('different seeds give different sequences', () => {
  const a = createRng(1);
  const b = createRng(2);
  const sa = Array.from({ length: 10 }, () => a.next());
  const sb = Array.from({ length: 10 }, () => b.next());
  assert.notDeepEqual(sa, sb);
});

test('known mulberry32 values are stable across platforms', () => {
  // Reference values for mulberry32(0) — guards against accidental algorithm changes.
  const r = createRng(0);
  const first = [r.next(), r.next(), r.next()];
  assert.deepEqual(
    first.map((x) => Math.round(x * 4294967296)),
    [1144304738, 1416247, 958946056],
  );
});

test('next() is in [0,1) and int(n) is in 0..n-1', () => {
  const r = createRng(99);
  for (let i = 0; i < 5000; i++) {
    const x = r.next();
    assert.ok(x >= 0 && x < 1);
    const k = r.int(7);
    assert.ok(Number.isInteger(k) && k >= 0 && k < 7);
  }
  assert.throws(() => r.int(0));
});

test('int(n) is roughly uniform', () => {
  const r = createRng(2024);
  const counts = new Array(6).fill(0);
  for (let i = 0; i < 60000; i++) counts[r.int(6)]++;
  for (const c of counts) assert.ok(Math.abs(c - 10000) < 600, `bucket ${c}`);
});

test('shuffle returns a new permutation and leaves the input alone', () => {
  const r = createRng(7);
  const input = Array.from({ length: 50 }, (_, i) => i);
  const copy = input.slice();
  const out = r.shuffle(input);
  assert.deepEqual(input, copy);
  assert.notEqual(out, input);
  assert.deepEqual([...out].sort((a, b) => a - b), copy);
  assert.notDeepEqual(out, copy);
});

test('rngFromState resumes the exact sequence', () => {
  const r = createRng(4242);
  for (let i = 0; i < 17; i++) r.next();
  const resumed = rngFromState(r.state());
  for (let i = 0; i < 100; i++) assert.equal(resumed.next(), r.next());
  assert.ok(Number.isInteger(r.state()) && r.state() >= 0 && r.state() <= 0xffffffff);
});

test('hashSeed is a stable uint32', () => {
  const h = hashSeed('chemsweeper');
  assert.equal(h, hashSeed('chemsweeper'));
  assert.ok(Number.isInteger(h) && h >= 0 && h <= 0xffffffff);
  assert.notEqual(hashSeed('a'), hashSeed('b'));
  assert.equal(typeof hashSeed(''), 'number');
});
