import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectQuestion, buildPool } from '../../src/learning/select.js';
import { emptyRecord, recordAnswer } from '../../src/learning/scheduler.js';

// Local mulberry32 so these tests do not depend on src/engine/rng.js.
function rngOf(seed) {
  let a = seed >>> 0;
  return { next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  } };
}
const fixed = (v) => ({ next: () => v });

const item = (key, objective, extra = {}) => ({ key, id: key, objective, topic: 't', module: 'm', level: 1, type: 'mc', ...extra });

test('empty pool returns null', () => {
  assert.equal(selectQuestion({ pool: [], records: {}, tick: 0, recent: [], rng: fixed(0) }), null);
});

test('deterministic for the same rng seed', () => {
  const pool = Array.from({ length: 12 }, (_, i) => item('q' + i, 'o' + (i % 4)));
  const run = (seed) => {
    const rng = rngOf(seed);
    const recent = [];
    const out = [];
    for (let i = 0; i < 20; i++) {
      const q = selectQuestion({ pool, records: {}, tick: i, recent, rng });
      out.push(q.key); recent.push(q.key);
    }
    return out;
  };
  assert.deepEqual(run(42), run(42));
});

test('never picks a recent item when an alternative exists', () => {
  const pool = Array.from({ length: 10 }, (_, i) => item('q' + i, 'o' + i));
  const recent = ['q0', 'q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7'];
  for (let s = 0; s < 50; s++) {
    const q = selectQuestion({ pool, records: {}, tick: 0, recent, rng: rngOf(s) });
    assert.ok(!recent.includes(q.key), `picked recent ${q.key}`);
  }
});

test('when every item is recent, only the most recent one is avoided', () => {
  const pool = [item('tmpl', 'o1'), item('q1', 'o2')];
  for (let s = 0; s < 10; s++) {
    assert.equal(selectQuestion({ pool, records: {}, tick: 0, recent: ['q1', 'tmpl'], rng: rngOf(s) }).key, 'q1');
  }
  const single = [item('only', 'o1')];
  assert.equal(selectQuestion({ pool: single, records: {}, tick: 0, recent: ['only'], rng: fixed(0) }).key, 'only');
});

test('missed-and-due items come first', () => {
  const missed = recordAnswer(emptyRecord(), { correct: false, tick: 0, day: 0 });
  const pool = [item('a', 'o1'), item('b', 'o2'), item('c', 'o3')];
  const q = selectQuestion({ pool, records: { b: missed }, tick: 5, recent: [], rng: rngOf(1) });
  assert.equal(q.key, 'b');
});

test('unseen preferred with unseenShare, otherwise the lowest-box due item', () => {
  const r1 = { ...emptyRecord(), seen: 2, box: 1, due: 0, lastResult: 'right' };
  const r3 = { ...emptyRecord(), seen: 5, box: 3, due: 0, lastResult: 'right' };
  const pool = [item('new', 'o1'), item('low', 'o2'), item('high', 'o3')];
  const records = { low: r1, high: r3 };
  assert.equal(selectQuestion({ pool, records, tick: 10, recent: [], rng: fixed(0.1) }).key, 'new');
  assert.equal(selectQuestion({ pool, records, tick: 10, recent: [], rng: fixed(0.9) }).key, 'low');
});

test('when nothing is due or unseen, picks the item due soonest', () => {
  const pool = [item('a', 'o1'), item('b', 'o2')];
  const records = { a: { ...emptyRecord(), seen: 1, box: 2, due: 50, lastResult: 'right' },
                    b: { ...emptyRecord(), seen: 1, box: 2, due: 30, lastResult: 'right' } };
  assert.equal(selectQuestion({ pool, records, tick: 0, recent: [], rng: fixed(0.5) }).key, 'b');
});

test('a skipped unseen item waits out its skip delay', () => {
  const pool = [item('skipped', 'o1'), item('other', 'o2')];
  const records = { skipped: { ...emptyRecord(), due: 10 } };
  for (let s = 0; s < 20; s++) {
    assert.equal(selectQuestion({ pool, records, tick: 5, recent: [], rng: rngOf(s) }).key, 'other');
  }
});

test('interleaving: avoids the same objective twice in a row when possible', () => {
  const pool = [item('a1', 'A'), item('a2', 'A'), item('a3', 'A'), item('b1', 'B')];
  for (let s = 0; s < 30; s++) {
    const q = selectQuestion({ pool, records: {}, tick: 0, recent: ['a1'], rng: rngOf(s) });
    assert.equal(q.objective, 'B');
  }
  const onlyA = [item('a1', 'A'), item('a2', 'A')];
  assert.equal(selectQuestion({ pool: onlyA, records: {}, tick: 0, recent: ['a1'], rng: fixed(0) }).key, 'a2');
});

test('interleaving over a long run: no immediate objective repeats', () => {
  const pool = [];
  for (const o of ['A', 'B', 'C']) for (let i = 0; i < 4; i++) pool.push(item(o + i, o));
  const rng = rngOf(7);
  let records = {};
  const recent = [];
  let prev = null;
  for (let tick = 0; tick < 60; tick++) {
    const q = selectQuestion({ pool, records, tick, recent, rng });
    assert.notEqual(q.objective, prev);
    prev = q.objective;
    records = { ...records, [q.key]: recordAnswer(records[q.key], { correct: tick % 3 !== 0, tick, day: 0 }) };
    recent.push(q.key);
  }
});

test('preferTypes nudges towards the preferred type', () => {
  const pool = [item('mc1', 'o1'), item('num1', 'o2', { type: 'numeric' }), item('mc2', 'o3')];
  let numeric = 0;
  for (let s = 0; s < 200; s++) {
    if (selectQuestion({ pool, records: {}, tick: 0, recent: [], rng: rngOf(s), preferTypes: ['numeric'] }).type === 'numeric') numeric++;
  }
  assert.ok(numeric > 100, `numeric picked ${numeric}/200`);
});

const bank = [
  { module: 'atoms', questions: [
    { id: 'atom-001', module: 'atoms', topic: 'iso', objective: 'atoms.iso', level: 1, type: 'mc', review: 'auto-validated' },
    { id: 'atom-002', module: 'atoms', topic: 'iso', objective: 'atoms.iso', level: 2, type: 'tf', review: 'draft' },
    { id: 'atom-003', module: 'atoms', topic: 'shells', objective: 'atoms.shells', level: 3, type: 'numeric', review: 'published' },
    { id: 'atom-004', module: 'atoms', topic: 'shells', objective: 'atoms.shells', level: 1, type: 'mc', review: 'retired' },
  ] },
  { module: 'moles', questions: [
    { id: 'mol-001', module: 'moles', topic: 'mass', objective: 'moles.mass', level: 3, type: 'numeric', review: 'auto-validated' },
  ] },
];
const templates = [
  { id: 'tmpl-molar-mass', module: 'moles', topic: 'mass', objective: 'moles.mass', level: 3, type: 'numeric', generate() {} },
  { id: 'tmpl-untyped', module: 'moles', topic: 'mass', objective: 'moles.mass', level: 2, generate() {} },
];

test('buildPool excludes draft and retired and includes templates', () => {
  const keys = buildPool(bank, templates).map((p) => p.key);
  assert.deepEqual(keys, ['atom-001', 'atom-003', 'mol-001', 'tmpl-molar-mass', 'tmpl-untyped']);
  const t = buildPool(bank, templates).find((p) => p.key === 'tmpl-molar-mass');
  assert.equal(t.source, 'template'); assert.equal(t.id, 'tmpl-molar-mass');
});

test('buildPool filters by module, topic, level and type', () => {
  assert.deepEqual(buildPool(bank, templates, { modules: ['atoms'] }).map((p) => p.key), ['atom-001', 'atom-003']);
  assert.deepEqual(buildPool(bank, templates, { topics: ['shells'] }).map((p) => p.key), ['atom-003']);
  assert.deepEqual(buildPool(bank, templates, { levels: [1, 2] }).map((p) => p.key), ['atom-001', 'tmpl-untyped']);
  assert.deepEqual(buildPool(bank, templates, { types: ['numeric'] }).map((p) => p.key), ['atom-003', 'mol-001', 'tmpl-molar-mass']);
  assert.deepEqual(buildPool(bank, templates, { modules: ['moles'], levels: [3], types: ['numeric'] }).map((p) => p.key), ['mol-001', 'tmpl-molar-mass']);
  assert.deepEqual(buildPool(bank, templates, { modules: [], levels: [] }).length, 5, 'empty filter = no filter');
});

test('buildPool accepts a flat question array and drops duplicate ids', () => {
  const flat = [...bank[0].questions, bank[0].questions[0]];
  assert.equal(buildPool(flat, []).length, 2);
});
