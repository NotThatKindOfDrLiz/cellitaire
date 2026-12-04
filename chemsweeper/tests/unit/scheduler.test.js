import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyRecord, recordAnswer, recordSkip, isDue } from '../../src/learning/scheduler.js';
import { LEARNING } from '../../src/learning/config.js';

const I = LEARNING.intervals;

test('emptyRecord has the documented shape and is JSON-safe', () => {
  const r = emptyRecord();
  assert.equal(r.box, 0);
  assert.equal(r.seen, 0);
  assert.equal(r.lastResult, null);
  assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
});

test('correct answers climb boxes with growing intervals', () => {
  let r = emptyRecord();
  r = recordAnswer(r, { correct: true, tick: 0, day: 0 });
  assert.equal(r.box, 1); assert.equal(r.due, I[1]);
  r = recordAnswer(r, { correct: true, tick: 10, day: 0 });
  assert.equal(r.box, 2); assert.equal(r.due, 10 + I[2]);
  assert.equal(r.right, 2); assert.equal(r.seen, 2); assert.equal(r.lastResult, 'right');
});

test('recordAnswer does not mutate its input', () => {
  const r = emptyRecord();
  const copy = structuredClone(r);
  recordAnswer(r, { correct: true, tick: 1, day: 0 });
  assert.deepEqual(r, copy);
});

test('a wrong answer drops to box 0 and comes back after intervals[0]', () => {
  let r = recordAnswer(emptyRecord(), { correct: true, tick: 0, day: 0 });
  r = recordAnswer(r, { correct: false, tick: 7, day: 0 });
  assert.equal(r.box, 0); assert.equal(r.due, 7 + I[0]); assert.equal(r.wrong, 1);
  assert.equal(r.lapses, 0, 'missing at box 1 is not a lapse');
  assert.equal(isDue(r, 7 + I[0] - 1), false);
  assert.equal(isDue(r, 7 + I[0]), true);
});

test('lapse counted when a learned item (box >= 2) is missed', () => {
  let r = emptyRecord();
  r = recordAnswer(r, { correct: true, tick: 0, day: 0 });
  r = recordAnswer(r, { correct: true, tick: 5, day: 0 });
  assert.equal(r.box, 2);
  r = recordAnswer(r, { correct: false, tick: 20, day: 0 });
  assert.equal(r.lapses, 1); assert.equal(r.box, 0);
});

test('afterExplanation: a correct answer only moves 0 -> 1', () => {
  let r = recordAnswer(emptyRecord(), { correct: false, tick: 0, day: 0 });
  r = recordAnswer(r, { correct: true, tick: 2, day: 0, afterExplanation: true });
  assert.equal(r.box, 1); assert.equal(r.due, 2 + I[1]);
  const again = recordAnswer(r, { correct: true, tick: 7, day: 0, afterExplanation: true });
  assert.equal(again.box, 1, 'never further than box 1 when afterExplanation');
});

test('minDaysForBox: same-day success cannot reach box 3; due is pushed out', () => {
  let r = emptyRecord();
  r = recordAnswer(r, { correct: true, tick: 0, day: 10 });   // box 1
  r = recordAnswer(r, { correct: true, tick: 5, day: 10 });   // box 2
  r = recordAnswer(r, { correct: true, tick: 17, day: 10 });  // would be 3, gated
  assert.equal(r.box, 2);
  assert.equal(r.due, 17 + I[2]);
  r = recordAnswer(r, { correct: true, tick: 30, day: 11 });  // one day later
  assert.equal(r.box, 3);
  r = recordAnswer(r, { correct: true, tick: 60, day: 12 });  // box 4 needs 3 days
  assert.equal(r.box, 3);
  r = recordAnswer(r, { correct: true, tick: 100, day: 14 }); // 2 days since last correct
  assert.equal(r.box, 3);
  r = recordAnswer(r, { correct: true, tick: 140, day: 17 });
  assert.equal(r.box, 4);
});

test('repeated questioning schedules a full sequence deterministically', () => {
  let r = emptyRecord();
  let tick = 0;
  let day = 0;
  const boxes = [];
  for (let i = 0; i < 8; i++) {
    tick = r.due > tick ? r.due : tick;
    r = recordAnswer(r, { correct: true, tick, day });
    boxes.push(r.box);
    day += 10;
  }
  assert.deepEqual(boxes, [1, 2, 3, 4, 5, 5, 5, 5]);
  assert.equal(r.due, tick + I[I.length - 1]);
});

test('skip pushes due by skipDelay and changes nothing else (no penalty)', () => {
  let r = recordAnswer(emptyRecord(), { correct: true, tick: 0, day: 0 });
  r = recordAnswer(r, { correct: true, tick: 5, day: 0 });
  const s = recordSkip(r, { tick: 30 });
  assert.equal(s.due, 30 + LEARNING.skipDelay);
  assert.deepEqual({ ...s, due: r.due }, r);
  const fresh = recordSkip(undefined, { tick: 3 });
  assert.equal(fresh.seen, 0); assert.equal(fresh.box, 0); assert.equal(fresh.due, 3 + LEARNING.skipDelay);
});

test('isDue treats a missing record as due', () => {
  assert.equal(isDue(undefined, 0), true);
});
