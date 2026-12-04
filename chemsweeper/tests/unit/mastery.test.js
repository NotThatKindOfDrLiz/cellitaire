import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyRecord, recordAnswer } from '../../src/learning/scheduler.js';
import { stage, objectiveMastery, summarise } from '../../src/learning/mastery.js';

const right = (r, tick, day = 0) => recordAnswer(r, { correct: true, tick, day });
const wrong = (r, tick, day = 0) => recordAnswer(r, { correct: false, tick, day });

test('stage progression from new to mastered', () => {
  let r = emptyRecord();
  assert.equal(stage(undefined), 'new');
  assert.equal(stage(r), 'new');
  r = wrong(r, 0);
  assert.equal(stage(r), 'seen');
  r = right(r, 2, 0); assert.equal(stage(r), 'recognising');
  r = right(r, 7, 0); assert.equal(stage(r), 'developing');
  r = right(r, 20, 1); assert.equal(stage(r), 'retrieving');
  r = right(r, 50, 5); assert.equal(stage(r), 'mastered');
});

test('a skip alone leaves the stage as new', () => {
  assert.equal(stage({ ...emptyRecord(), due: 5 }), 'new');
});

test('needs-review after missing a learned item, until it climbs back', () => {
  let r = emptyRecord();
  r = right(r, 0); r = right(r, 5);           // box 2
  r = wrong(r, 20);
  assert.equal(stage(r), 'needs-review');
  r = right(r, 22);                            // box 1, last answer right
  assert.equal(stage(r, 23), 'recognising', 'not due yet');
  assert.equal(stage(r, 22 + 5), 'needs-review', 'due and lapsed');
  r = right(r, 27);                            // back to box 2
  assert.equal(stage(r, 1000), 'developing');
});

test('missing an item that was only ever at box 1 is not needs-review', () => {
  let r = right(emptyRecord(), 0);
  r = wrong(r, 5);
  assert.equal(stage(r, 100), 'seen');
});

test('objectiveMastery averages box progress over item keys', () => {
  const records = { a: { ...emptyRecord(), seen: 3, box: 4 }, b: { ...emptyRecord(), seen: 1, box: 2 } };
  assert.equal(objectiveMastery(records, ['a', 'b']), (1 + 0.5) / 2);
  assert.equal(objectiveMastery(records, ['a', 'b', 'c']), 0.5);
  assert.equal(objectiveMastery(records, []), 0);
  assert.equal(objectiveMastery({ a: { ...emptyRecord(), seen: 1, box: 5 } }, ['a']), 1);
});

test('summarise counts per module/topic/objective; template variants share a key', () => {
  const curriculum = { modules: [
    { id: 'm1', title: 'Module 1', topics: [{ id: 't1', objectives: ['o1', { id: 'o2', title: 'Obj 2' }] }] },
    { id: 'm2', title: 'Empty module' },
  ] };
  const bank = [{ module: 'm1', questions: [
    { id: 'q1', module: 'm1', topic: 't1', objective: 'o1' },
    { id: 'q2', module: 'm1', topic: 't1', objective: 'o1' },
    { id: 'q3', module: 'm1', topic: 't1', objective: 'o2' },
  ] }, { key: 'tmpl-a', id: 'tmpl-a', module: 'm1', topic: 't2', objective: 'o3' }];
  const lapsed = wrong(right(right(emptyRecord(), 0), 5), 20);
  const records = {
    q1: { ...emptyRecord(), seen: 4, right: 4, box: 4, due: 200 },
    q3: lapsed,
    'tmpl-a': { ...emptyRecord(), seen: 1, right: 1, box: 1, due: 10 },
    'tmpl-a#7': { ...emptyRecord(), seen: 9, box: 5 }, // per-variant keys are ignored
  };
  const s = summarise(records, curriculum, bank, { tick: 30 });
  const o1 = s.modules.m1.topics.t1.objectives.o1;
  assert.equal(o1.total, 2); assert.equal(o1.encountered, 1); assert.equal(o1.practised, 1);
  assert.equal(o1.mastered, 1); assert.equal(o1.mastery, 0.5);
  const o2 = s.modules.m1.topics.t1.objectives.o2;
  assert.equal(o2.title, 'Obj 2'); assert.equal(o2.needsReview, 1); assert.equal(o2.dueCount, 1);
  assert.equal(s.modules.m1.topics.t2.objectives.o3.total, 1);
  assert.equal(s.modules.m1.topics.t2.dueCount, 1);
  assert.equal(s.modules.m1.total, 4); assert.equal(s.modules.m1.encountered, 3);
  assert.equal(s.modules.m2.total, 0); assert.equal(s.modules.m2.mastery, 0);
  assert.equal(s.overall.total, 4);
  assert.ok(s.overall.mastery >= 0 && s.overall.mastery <= 1);
});

test('summarise ignores prototype-polluting ids', () => {
  const s = summarise({}, { modules: [{ id: '__proto__' }] }, [{ id: 'x', module: 'constructor', topic: 't', objective: 'o' }]);
  assert.deepEqual(Object.keys(s.modules), []);
  assert.equal({}.topics, undefined);
});
