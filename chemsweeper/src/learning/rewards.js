// Energy (kJ) rewards with anti-farming rules. Pure; every number comes from REWARDS/LEARNING.
import { LEARNING, REWARDS } from './config.js';

const nonNeg = (n) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/**
 * Reward for one answer. Rules, in order:
 *  1. skipped or incorrect -> 0.
 *  2. this item was rewarded within farmCooldown ticks (prevRec.lastRewardTick) -> 0.
 *  3. the item was already mastered before this answer (prevRec.box >= masteredBox) and
 *     is level 1 -> masteredLevel1Reward.
 *  4. retrieved after a miss: the previous answer was wrong, this is not the
 *     re-ask straight after the explanation (afterExplanation false), and at least
 *     intervals[0] ticks have passed since that miss -> retrievedAfterMiss.
 *  5. otherwise -> correct[level] (0 for an unknown level).
 *  Finally capped so balance + kJ never exceeds maxBalance (when `balance` is given),
 *  and never negative.
 * question: { level }. prevRec: the record before this answer. (`rec`, the record after it,
 * may be passed for symmetry with the contract but is not needed by any rule.)
 * Call markRewarded(rec, tick) when kJ > 0 so the cooldown can see it.
 */
export function rewardFor({ question, prevRec, correct, tick, skipped = false, afterExplanation = false, balance }) {
  if (skipped) return { kJ: nonNeg(REWARDS.skip), reason: 'Skipped: no energy, no penalty.' };
  if (!correct) return { kJ: nonNeg(REWARDS.incorrect), reason: 'Not quite: no energy this time.' };
  const prev = prevRec || null;
  const t = Number.isInteger(tick) ? tick : 0;
  if (prev && Number.isInteger(prev.lastRewardTick) && t - prev.lastRewardTick < REWARDS.farmCooldown) {
    return { kJ: 0, reason: 'No energy this time: you answered this one recently.' };
  }
  const level = question && Number.isInteger(question.level) ? question.level : null;
  let kJ;
  let reason;
  if (prev && prev.box >= LEARNING.masteredBox && level === 1) {
    kJ = REWARDS.masteredLevel1Reward;
    reason = 'Correct (already mastered).';
  } else if (prev && prev.lastResult === 'wrong' && !afterExplanation &&
             Number.isInteger(prev.lastTick) && t - prev.lastTick >= LEARNING.intervals[0]) {
    kJ = REWARDS.retrievedAfterMiss;
    reason = 'Correct: remembered one you missed before.';
  } else {
    kJ = (level != null && Object.hasOwn(REWARDS.correct, level)) ? REWARDS.correct[level] : 0;
    reason = 'Correct.';
  }
  kJ = nonNeg(kJ);
  if (Number.isFinite(balance)) {
    const room = nonNeg(REWARDS.maxBalance - balance);
    if (kJ > room) { kJ = room; reason = room ? `${reason} Energy store nearly full.` : 'Correct, but the energy store is full.'; }
  }
  return { kJ, reason };
}

/** Returns a new record noting that this item was rewarded at `tick`. */
export function markRewarded(rec, tick) {
  return { ...rec, lastRewardTick: Number.isInteger(tick) ? tick : 0 };
}

/** Adds kJ to a balance, clamped to 0..maxBalance. */
export function addEnergy(balance, kJ) {
  const b = Number.isFinite(balance) ? balance : 0;
  const k = Number.isFinite(kJ) ? kJ : 0;
  return Math.max(0, Math.min(REWARDS.maxBalance, Math.floor(b + k)));
}

/** Spend kJ; returns { ok, balance }. Never goes negative. */
export function spendEnergy(balance, cost) {
  const b = Number.isFinite(balance) ? Math.max(0, balance) : 0;
  const c = nonNeg(cost);
  return b >= c ? { ok: true, balance: b - c } : { ok: false, balance: b };
}
