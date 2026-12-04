import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportText, importText, MAX_IMPORT_BYTES } from '../../src/persistence/transfer.js';
import { defaults, SCHEMA_VERSION } from '../../src/persistence/schema.js';
import { emptyRecord, recordAnswer } from '../../src/learning/scheduler.js';

function sample() {
  const d = defaults();
  d.settings.theme = 'dark'; d.settings.modules = ['atomic-structure', 'moles'];
  d.learning.records['atom-001'] = recordAnswer(emptyRecord(), { correct: true, tick: 3, day: 2 });
  d.learning.tick = 4; d.learning.energy = 25; d.learning.answered = 4; d.learning.correct = 3;
  d.discoveries = { 'atom.isotopes': true };
  return d;
}

const NOW = Date.UTC(2026, 11, 3, 12, 0, 0);

test('export is pretty JSON with a header', () => {
  const text = exportText(sample(), { appVersion: '0.1.0', now: NOW });
  const doc = JSON.parse(text);
  assert.equal(doc.app, 'ChemSweeper');
  assert.equal(doc.schema, SCHEMA_VERSION);
  assert.equal(doc.exportedAt, '2026-12-03T12:00:00.000Z');
  assert.equal(doc.appVersion, '0.1.0');
  assert.ok(text.includes('\n  "app"'), 'indented');
});

test('export -> import round-trip is lossless', () => {
  const s = sample();
  const r = importText(exportText(s, { appVersion: '0.1.0', now: NOW }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.data, s);
  assert.deepEqual(r.notes, []);
});

test('a bare save object is accepted', () => {
  const r = importText(JSON.stringify(sample()));
  assert.equal(r.ok, true);
  assert.deepEqual(r.data, sample());
});

test('rejects non-strings, non-JSON, wrong apps and non-objects', () => {
  for (const t of [null, 5, {}, '', 'not json', '<script>alert(1)</script>', 'null', '[1,2]', '"str"', '42',
    JSON.stringify({ app: 'Cellitaire', save: sample() })]) {
    const r = importText(t);
    assert.equal(r.ok, false, String(t));
    assert.equal(r.data, null);
    assert.ok(r.notes.length >= 1);
  }
});

test('rejects text over 1 MB (including a 2 MB string)', () => {
  const big = 'x'.repeat(2 * 1024 * 1024);
  const r = importText(big);
  assert.equal(r.ok, false);
  assert.match(r.notes[0], /too large/);
  const padded = JSON.stringify({ ...sample(), pad: 'é'.repeat(MAX_IMPORT_BYTES / 2 + 10) }); // < 1M chars, > 1 MB bytes
  assert.ok(padded.length < MAX_IMPORT_BYTES);
  assert.equal(importText(padded).ok, false);
});

test('rejects future schemas without crashing', () => {
  const doc = JSON.parse(exportText(sample(), { now: NOW }));
  doc.save.schema = 99;
  const r = importText(JSON.stringify(doc));
  assert.equal(r.ok, false);
  assert.match(r.notes.join(' '), /newer/);
});

test('hostile content is cleaned and reported', () => {
  const text = `{"app":"ChemSweeper","schema":1,"save":{"schema":1,"__proto__":{"isAdmin":true},
    "settings":{"theme":"<img onerror=x>","chemLevels":"all","frequency":"study"},
    "learning":{"energy":1e308,"tick":-5,"records":{"__proto__":{"box":3},"q 1":{"box":1},"atom-001":{"box":"3","seen":1e99}}},
    "game":{"v":1,"width":9,"height":9,"cells":"zzz"},
    "constructor":{"prototype":{"x":1}}}}`;
  const r = importText(text);
  assert.equal(r.ok, true);
  assert.equal({}.isAdmin, undefined);
  assert.equal(r.data.settings.theme, 'system');
  assert.deepEqual(r.data.settings.chemLevels, [1, 2, 3, 4]);
  assert.equal(r.data.settings.frequency, 'study');
  assert.equal(r.data.learning.energy, 999);
  assert.equal(r.data.learning.tick, 0);
  assert.deepEqual(Object.keys(r.data.learning.records), ['atom-001']);
  assert.equal(r.data.learning.records['atom-001'].box, 0);
  assert.equal(r.data.learning.records['atom-001'].seen, 10_000_000);
  assert.equal(r.data.game, null);
  assert.ok(r.notes.length >= 5, r.notes.join('\n'));
  assert.ok(r.notes.some((n) => /game/.test(n)));
});

test('deeply nested JSON does not crash', () => {
  const deep = '['.repeat(100000) + ']'.repeat(100000);
  const r = importText(deep);
  assert.equal(r.ok, false);
});
