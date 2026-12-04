import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCHEMA_VERSION, defaults, validate, migrate, validateGame } from '../../src/persistence/schema.js';
import { createStorage, SAVE_KEY, CORRUPT_KEY } from '../../src/persistence/storage-browser.js';
import { emptyRecord, recordAnswer } from '../../src/learning/scheduler.js';
import { REWARDS } from '../../src/learning/config.js';

function game(overrides = {}) {
  const width = 9, height = 9;
  const cells = 'r'.repeat(10) + 'f' + 'h'.repeat(70);
  return { v: 1, width, height, hazardCount: 10, seed: 123, noGuess: true, verified: true, status: 'playing',
    hazards: [80, 1, 2, 3, 4, 5, 6, 7, 8, 9], cells, firstIndex: 40, explodedIndex: null,
    shieldArmed: false, assisted: false, moves: 3, ...overrides };
}

function sample() {
  const d = defaults();
  d.learning.records['atom-001'] = recordAnswer(emptyRecord(), { correct: true, tick: 3, day: 2 });
  d.learning.records['tmpl-molar-mass'] = recordAnswer(emptyRecord(), { correct: false, tick: 4, day: 2 });
  d.learning.tick = 5; d.learning.energy = 40; d.learning.answered = 5; d.learning.correct = 3;
  d.game = validateGame(game());
  d.gameMeta = { elapsedMs: 12000, questionsThisGame: 2, energyEarnedThisGame: 10 };
  d.discoveries = { 'atom.isotopes': true };
  d.achievements = { 'first-win': 20001 };
  d.stats.gamesWon.introductory.unassisted = 2;
  d.stats.bestTimes.introductory = 45000;
  return d;
}

test('defaults are valid, JSON-safe and stable under validate', () => {
  const d = defaults();
  assert.equal(d.schema, SCHEMA_VERSION);
  const { data, notes } = validate(d);
  assert.deepEqual(data, d);
  assert.deepEqual(notes, []);
  assert.deepEqual(JSON.parse(JSON.stringify(d)), d);
});

test('validate keeps a full valid save unchanged', () => {
  const s = sample();
  const { data, notes } = validate(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(data, s);
  assert.deepEqual(notes, []);
});

test('validate never throws on garbage and returns defaults with notes', () => {
  for (const g of [null, undefined, 42, 'x', [], true, () => 1, new Date(0)]) {
    const { data, notes } = validate(g);
    assert.deepEqual(data, defaults());
    assert.ok(notes.length >= 1);
  }
  const hostile = { get settings() { throw new Error('boom'); } };
  assert.deepEqual(validate(hostile).data, defaults());
});

test('wrong types and huge numbers are reset or clamped', () => {
  const raw = {
    schema: 1,
    settings: { frequency: 'insane', chemLevels: [1, 9, '2', 3], noGuess: 'yes', theme: 'dark', custom: { width: 1e9, height: -4, hazards: 1e12 }, evil: 1 },
    learning: { tick: 1e300, energy: 1e9, answered: 5, correct: 50, records: { a: { box: 99, due: -5, right: 1.7, seen: 'lots', lastResult: 'maybe', extra: 1 } } },
  };
  const { data, notes } = validate(raw);
  assert.equal(data.settings.frequency, 'balanced');
  assert.deepEqual(data.settings.chemLevels, [1, 3]);
  assert.equal(data.settings.noGuess, true);
  assert.equal(data.settings.theme, 'dark');
  assert.ok(!('evil' in data.settings));
  assert.deepEqual(data.settings.custom, { width: 30, height: 5, hazards: 30 * 5 - 9 });
  assert.equal(data.learning.energy, REWARDS.maxBalance);
  assert.ok(data.learning.tick <= 1e9);
  assert.equal(data.learning.correct, 5);
  const rec = data.learning.records.a;
  assert.equal(rec.box, 5); assert.equal(rec.due, 0); assert.equal(rec.right, 1); assert.equal(rec.seen, 0);
  assert.equal(rec.lastResult, null); assert.ok(!('extra' in rec));
  assert.ok(notes.length > 5);
});

test('prototype-pollution keys are dropped and do not pollute', () => {
  const text = '{"schema":1,"__proto__":{"polluted":1},"learning":{"records":{"__proto__":{"box":1},"constructor":{"box":2},"ok-1":{"box":1,"seen":1}}},"discoveries":{"__proto__":true,"x":true},"settings":{"__proto__":{"theme":"dark"}}}';
  const { data } = validate(JSON.parse(text));
  assert.equal({}.polluted, undefined);
  assert.equal(Object.getPrototypeOf(data.learning.records), Object.prototype);
  assert.deepEqual(Object.keys(data.learning.records), ['ok-1']);
  assert.deepEqual(Object.keys(data.discoveries), ['x']);
  assert.equal(data.settings.theme, 'system');
  assert.equal(Object.hasOwn(data, '__proto__'), false);
});

test('absurd sizes are capped', () => {
  const records = {};
  for (let i = 0; i < 6000; i++) records['q' + i] = { box: 1, seen: 1 };
  const { data, notes } = validate({ schema: 1, learning: { records }, settings: { modules: Array(1000).fill('m') } });
  assert.equal(Object.keys(data.learning.records).length, 5000);
  assert.deepEqual(data.settings.modules, []);
  assert.ok(notes.some((n) => /records/.test(n)));
  const longKey = 'a'.repeat(500);
  assert.deepEqual(validate({ learning: { records: { [longKey]: { box: 1 } } } }).data.learning.records, {});
});

test('invalid game is dropped but learning progress is kept', () => {
  const bad = [
    game({ width: 99 }), game({ cells: 'hhh' }), game({ cells: 'x'.repeat(81) }),
    game({ hazards: [1, 1, 2, 3, 4, 5, 6, 7, 8, 9] }), game({ hazards: [81, 1, 2, 3, 4, 5, 6, 7, 8, 9] }),
    game({ hazards: [1, 2] }), game({ status: 'exploded' }), game({ hazards: null }), game({ firstIndex: -1 }),
    game({ v: 2 }), 'game', [1, 2],
  ];
  for (const g of bad) {
    const s = sample();
    s.game = g;
    const { data, notes } = validate(s);
    assert.equal(data.game, null, JSON.stringify(g).slice(0, 80));
    assert.deepEqual(data.gameMeta, defaults().gameMeta);
    assert.deepEqual(data.learning, sample().learning);
    assert.ok(notes.some((n) => /game/.test(n)));
  }
});

test('valid game hazards are kept (sorted) and unknown game keys dropped', () => {
  const g = validateGame({ ...game(), secret: 'x' });
  assert.deepEqual(g.hazards, [1, 2, 3, 4, 5, 6, 7, 8, 9, 80]);
  assert.ok(!('secret' in g));
  assert.ok(validateGame(game({ status: 'ready', hazards: null, firstIndex: null, cells: 'h'.repeat(81) })));
});

test('migrate accepts schema 1, rejects future, missing and non-integer schemas', () => {
  assert.equal(migrate(sample()).ok, true);
  const future = migrate({ ...sample(), schema: 2 });
  assert.equal(future.ok, false);
  assert.match(future.notes[0], /newer/);
  assert.deepEqual(future.data, defaults());
  for (const raw of [{}, { schema: '1' }, { schema: 0 }, { schema: 1.5 }, null, 'x', []]) {
    const r = migrate(raw);
    assert.equal(r.ok, false);
    assert.deepEqual(r.data, defaults());
  }
});

// ---------- storage-browser via an injected fake backend ----------

function fakeStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), map: m };
}

test('storage: write then load round-trips; clear removes it', () => {
  const be = fakeStorage();
  const st = createStorage(be);
  assert.equal(st.storageAvailable(), true);
  assert.deepEqual(st.loadSave(), defaults());
  assert.equal(st.writeSave(sample()), true);
  assert.deepEqual(st.loadSave(), sample());
  assert.equal(st.clearSave(), true);
  assert.equal(be.map.has(SAVE_KEY), false);
});

test('storage: corrupt data keeps a copy and returns defaults', () => {
  const be = fakeStorage({ [SAVE_KEY]: '{not json' });
  const st = createStorage(be);
  const r = st.loadSaveReport();
  assert.equal(r.corrupt, true);
  assert.deepEqual(r.data, defaults());
  assert.equal(be.map.get(CORRUPT_KEY), '{not json');
  const future = fakeStorage({ [SAVE_KEY]: JSON.stringify({ schema: 7 }) });
  assert.deepEqual(createStorage(future).loadSave(), defaults());
  assert.equal(future.map.get(CORRUPT_KEY), JSON.stringify({ schema: 7 }));
});

test('storage: unavailable or throwing backends fail soft', () => {
  const none = createStorage(() => { throw new Error('SecurityError'); });
  assert.equal(none.storageAvailable(), false);
  assert.deepEqual(none.loadSave(), defaults());
  assert.equal(none.writeSave(defaults()), false);
  assert.equal(none.clearSave(), false);
  const throwing = createStorage({ getItem() { throw new Error('x'); }, setItem() { throw new Error('quota'); }, removeItem() { throw new Error('x'); } });
  assert.equal(throwing.storageAvailable(), false);
  assert.deepEqual(throwing.loadSave(), defaults());
  assert.equal(throwing.writeSave(sample()), false);
  assert.equal(createStorage(undefined).storageAvailable(), false);
});
