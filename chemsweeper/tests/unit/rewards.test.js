import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewardFor, markRewarded, addEnergy, spendEnergy } from '../../src/learning/rewards.js';
import { emptyRecord, recordAnswer } from '../../src/learning/scheduler.js';
import { REWARDS, LEARNING } from '../../src/learning/config.js';

const q = (level) => ({ id: 'x', level });

function answer(prevRec, { correct, tick, day = 0, afterExplanation = false, level = 2, balance }) {
  const rec = recordAnswer(prevRec, { correct, tick, day, afterExplanation });
  const r = rewardFor({ question: q(level), rec, prevRec, correct, tick, afterExplanation, balance });
  return { rec: r.kJ > 0 ? markRewarded(rec, tick) : rec, r };
}

test('correct gives the level reward with a reason', () => {
  for (const level of [1, 2, 3, 4]) {
    const { r } = answer(emptyRecord(), { correct: true, tick: 0, level });
    assert.equal(r.kJ, REWARDS.correct[level]);
    assert.equal(typeof r.reason, 'string'); assert.ok(r.reason.length > 0);
  }
});

test('no reward for incorrect or skipped', () => {
  assert.equal(answer(emptyRecord(), { correct: false, tick: 0 }).r.kJ, 0);
  assert.equal(rewardFor({ question: q(3), prevRec: emptyRecord(), correct: false, tick: 0, skipped: true }).kJ, 0);
});

test('farming: the same item pays nothing again within farmCooldown', () => {
  let { rec, r } = answer(emptyRecord(), { correct: true, tick: 0 });
  assert.ok(r.kJ > 0);
  ({ rec, r } = answer(rec, { correct: true, tick: REWARDS.farmCooldown - 1 }));
  assert.equal(r.kJ, 0);
  assert.match(r.reason, /recently/);
  ({ rec, r } = answer(rec, { correct: true, tick: REWARDS.farmCooldown, day: 5 }));
  assert.ok(r.kJ > 0, 'pays again after the cooldown');
});

test('farming: wrong-then-right cycling cannot beat the cooldown', () => {
  let rec = emptyRecord();
  let total = 0;
  for (let tick = 0; tick < 40; tick += 2) {
    const res = answer(rec, { correct: tick % 4 === 2, tick });
    rec = res.rec; total += res.r.kJ;
  }
  assert.ok(total <= 2 * REWARDS.retrievedAfterMiss, `farmed ${total} kJ`);
});

test('retrievedAfterMiss bonus after the interval, but not right after the explanation', () => {
  const missed = recordAnswer(emptyRecord(), { correct: false, tick: 10, day: 0 });
  const later = rewardFor({ question: q(2), prevRec: missed, correct: true, tick: 10 + LEARNING.intervals[0] });
  assert.equal(later.kJ, REWARDS.retrievedAfterMiss);
  assert.match(later.reason, /missed/);
  const soon = rewardFor({ question: q(2), prevRec: missed, correct: true, tick: 11 });
  assert.equal(soon.kJ, REWARDS.correct[2]);
  const afterExpl = rewardFor({ question: q(2), prevRec: missed, correct: true, tick: 12, afterExplanation: true });
  assert.equal(afterExpl.kJ, REWARDS.correct[2]);
});

test('mastered level-1 items give only the token reward; mastered level-3 do not', () => {
  const mastered = { ...emptyRecord(), seen: 6, right: 6, box: LEARNING.masteredBox, lastResult: 'right', lastTick: 0 };
  assert.equal(rewardFor({ question: q(1), prevRec: mastered, correct: true, tick: 100 }).kJ, REWARDS.masteredLevel1Reward);
  assert.equal(rewardFor({ question: q(3), prevRec: mastered, correct: true, tick: 100 }).kJ, REWARDS.correct[3]);
});

test('cap at maxBalance and never negative', () => {
  const r = rewardFor({ question: q(3), prevRec: null, correct: true, tick: 0, balance: REWARDS.maxBalance - 2 });
  assert.equal(r.kJ, 2);
  assert.equal(rewardFor({ question: q(3), prevRec: null, correct: true, tick: 0, balance: REWARDS.maxBalance }).kJ, 0);
  assert.equal(rewardFor({ question: q(3), prevRec: null, correct: true, tick: 0, balance: REWARDS.maxBalance + 500 }).kJ, 0);
  for (const prevRec of [null, emptyRecord(), { lastRewardTick: 'x', box: -9 }, { lastRewardTick: 1e12 }]) {
    for (const question of [q(1), q(99), null, {}]) {
      for (const correct of [true, false]) {
        const out = rewardFor({ question, prevRec, correct, tick: 5, balance: -10 });
        assert.ok(out.kJ >= 0 && Number.isInteger(out.kJ), JSON.stringify(out));
      }
    }
  }
});

test('energy helpers clamp to 0..maxBalance', () => {
  assert.equal(addEnergy(990, 50), REWARDS.maxBalance);
  assert.equal(addEnergy(5, -50), 0);
  assert.equal(addEnergy(NaN, 5), 5);
  assert.deepEqual(spendEnergy(10, 15), { ok: false, balance: 10 });
  assert.deepEqual(spendEnergy(20, 15), { ok: true, balance: 5 });
});
