import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordAnswer, checkAnswer, pickQuestion, chapterStats, emptyRecord, LEARNING } from '../../src/learning/learning.js';
import { normalise, newSave, starsFor, START_HINTS } from '../../src/save.js';

const Q = (id, chapter, level = 1, extra = {}) => ({ id, chapter, level, type: 'qcm', choices: ['a', 'b', 'c', 'd'], answer: 1, ...extra });

test('a wrong answer resets to box 0 and is due soon; right answers climb', () => {
  let r = recordAnswer(null, { correct: false, tick: 10, day: 1 });
  assert.equal(r.box, 0); assert.equal(r.due, 10 + LEARNING.intervals[0]); assert.equal(r.lastResult, 'wrong');
  r = recordAnswer(r, { correct: true, tick: 12, day: 1 });
  assert.equal(r.box, 1);
  r = recordAnswer(r, { correct: true, tick: 20, day: 1 });
  assert.equal(r.box, 2);
  r = recordAnswer(r, { correct: true, tick: 30, day: 1 });
  assert.equal(r.box, 2, 'box 3 needs another day');
  r = recordAnswer(r, { correct: true, tick: 40, day: 2 });
  assert.equal(r.box, 3);
});

test('checkAnswer for each type', () => {
  assert.equal(checkAnswer(Q('c1-001', 1), 1), true);
  assert.equal(checkAnswer(Q('c1-001', 1), 0), false);
  assert.equal(checkAnswer({ type: 'vf', vrai: false }, false), true);
  assert.equal(checkAnswer({ type: 'vf', vrai: false }, true), false);
  assert.equal(checkAnswer({ type: 'ordre', steps: ['a', 'b', 'c'] }, ['a', 'b', 'c']), true);
  assert.equal(checkAnswer({ type: 'ordre', steps: ['a', 'b', 'c'] }, ['b', 'a', 'c']), false);
  assert.equal(checkAnswer({ type: 'raisonnement', answer: 2 }, 2), true);
});

test('pickQuestion: only unlocked chapters, focus chapter first, easy levels first', () => {
  const qs = [Q('c1-001', 1, 1), Q('c1-002', 1, 3), Q('c2-001', 2, 1), Q('c5-001', 5, 1)];
  for (let k = 0; k < 20; k++) {
    const q = pickQuestion(qs, {}, { chapters: [1, 2], focus: 2, tick: 0, rng: () => 0.1 });
    assert.equal(q.id, 'c2-001');
  }
  const q = pickQuestion(qs, {}, { chapters: [1], focus: 1, tick: 0, rng: () => 0.1 });
  assert.equal(q.id, 'c1-001');
});

test('pickQuestion: a missed question comes back once due, from an earlier chapter too', () => {
  const qs = [Q('c1-001', 1), Q('c2-001', 2), Q('c2-002', 2)];
  const records = { 'c1-001': recordAnswer(null, { correct: false, tick: 5, day: 1 }) };
  assert.notEqual(pickQuestion(qs, records, { chapters: [1, 2], focus: 2, tick: 6, rng: () => 0 }).id, 'c1-001');
  assert.equal(pickQuestion(qs, records, { chapters: [1, 2], focus: 2, tick: 7, rng: () => 0 }).id, 'c1-001');
});

test('pickQuestion: avoids the most recent questions, falls back when everything is recent', () => {
  const qs = [Q('c1-001', 1), Q('c1-002', 1)];
  assert.equal(pickQuestion(qs, {}, { chapters: [1], focus: 1, tick: 0, recent: ['c1-001'], rng: () => 0 }).id, 'c1-002');
  assert.ok(pickQuestion(qs, {}, { chapters: [1], focus: 1, tick: 0, recent: ['c1-001', 'c1-002'], rng: () => 0 }));
  assert.equal(pickQuestion(qs, {}, { chapters: [3], focus: 3, tick: 0 }), null);
});

test('chapterStats counts seen, mastered and to-review', () => {
  const qs = [Q('c1-001', 1), Q('c1-002', 1), Q('c1-003', 1)];
  const st = chapterStats(qs, { 'c1-001': { ...emptyRecord(), box: 4, lastResult: 'right' }, 'c1-002': { ...emptyRecord(), lastResult: 'wrong' } }, 1);
  assert.deepEqual(st, { total: 3, seen: 2, mastered: 1, toReview: 1 });
});

test('save: normalise repairs junk and keeps valid data', () => {
  assert.deepEqual(normalise(null, 42), newSave());
  assert.deepEqual(normalise('x', 42), newSave());
  const s = normalise({ unlocked: 99, hints: -3, stars: { 0: 3, 1: 7, 50: 2 }, learning: { records: { 'c1-001': { box: 9, due: 4, lastResult: 'nope' }, 'bad': {} }, answered: 2, correct: 5 } }, 42);
  assert.equal(s.unlocked, 0); assert.equal(s.hints, START_HINTS);
  assert.deepEqual(s.stars, { 0: 3 });
  assert.deepEqual(Object.keys(s.learning.records), ['c1-001']);
  assert.equal(s.learning.records['c1-001'].box, 0); assert.equal(s.learning.records['c1-001'].lastResult, null);
  assert.equal(s.learning.correct, 0);
});

test('save: open regions keep their own progress, journey progress stays within 42', () => {
  const s = normalise({ unlocked: 42, open: { 7: 3, 2: 5, 8: 1 }, introsSeen: [1, 7, 9] }, 49);
  assert.equal(s.unlocked, 42);
  assert.deepEqual(s.open, { 7: 3 });
  assert.deepEqual(s.introsSeen, [1, 7]);
  assert.deepEqual(normalise({ open: { 7: 9 } }, 49).open, {});
  assert.equal(normalise({ unlocked: 43 }, 49).unlocked, 0);
  assert.deepEqual(normalise({ learning: { records: { 'c7-001': { box: 1 }, 'c8-001': {} } } }, 49).learning.records['c7-001'].box, 1);
  assert.deepEqual(newSave().open, {});
});

test('stars: par gives 3, within 1.5x gives 2, hints cap at 2', () => {
  assert.equal(starsFor(20, 20, false), 3);
  assert.equal(starsFor(30, 20, false), 2);
  assert.equal(starsFor(31, 20, false), 1);
  assert.equal(starsFor(18, 20, true), 2);
});
