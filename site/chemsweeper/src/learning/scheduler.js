// Spaced repetition (Leitner boxes advanced per question answered, i.e. per tick).
// Pure and content-agnostic: one plain-JSON record per item key (a question id, or a
// template id so that every generated variant shares one record).
import { LEARNING } from './config.js';

const LAST_BOX = LEARNING.intervals.length - 1;

export function emptyRecord() {
  return {
    box: 0, due: 0, right: 0, wrong: 0, lapses: 0, seen: 0,
    lastTick: null,        // tick of the last answer (right or wrong)
    lastDay: null,         // day number of the last answer (right or wrong)
    lastCorrectDay: null,  // day number of the last correct answer (for minDaysForBox)
    lastResult: null,      // 'right' | 'wrong' | null
    lastRewardTick: null,  // tick of the last kJ reward (set by rewards.markRewarded)
  };
}

function base(rec) {
  return { ...emptyRecord(), ...(rec || {}) };
}

function int(n, fallback) {
  return Number.isInteger(n) ? n : fallback;
}

/**
 * Record an answer. Returns a new record; never mutates `rec`.
 * - wrong: box -> 0, due = tick + intervals[0], wrong++, and lapses++ if the item was at
 *   box >= needsReviewFromBox (it had been learned and was forgotten).
 * - right: box + 1 (capped), due = tick + intervals[newBox], right++.
 *   * afterExplanation: the explanation was just shown for this item, so the answer is
 *     only short-term recall: box 0 -> 1 at most, never further.
 *   * time gate: reaching box n (n in minDaysForBox) also needs minDaysForBox[n] days since
 *     the last correct answer. If not met, the box stays and due is pushed out by the
 *     current box's interval.
 */
export function recordAnswer(rec, { correct, tick, day, afterExplanation = false }) {
  const r = base(rec);
  const t = int(tick, 0);
  const d = Number.isInteger(day) ? day : null;
  r.seen += 1;
  r.lastTick = t;
  r.lastDay = d;
  if (!correct) {
    if (r.box >= LEARNING.needsReviewFromBox) r.lapses += 1;
    r.wrong += 1;
    r.box = 0;
    r.due = t + LEARNING.intervals[0];
    r.lastResult = 'wrong';
    return r;
  }
  let target = Math.min(r.box + 1, LAST_BOX);
  if (afterExplanation) target = Math.max(r.box, Math.min(target, 1));
  const minDays = LEARNING.minDaysForBox[target];
  if (target > r.box && minDays != null && r.lastCorrectDay != null) {
    // Unknown `day` counts as "not enough time has passed".
    if (d == null || d - r.lastCorrectDay < minDays) target = r.box;
  }
  r.box = target;
  r.due = t + LEARNING.intervals[target];
  r.right += 1;
  r.lastResult = 'right';
  if (d != null) r.lastCorrectDay = d;
  return r;
}

/** Skipped: comes back after skipDelay ticks. Nothing else changes (no penalty). */
export function recordSkip(rec, { tick }) {
  const r = base(rec);
  r.due = int(tick, 0) + LEARNING.skipDelay;
  return r;
}

export function isDue(rec, tick) {
  if (!rec) return true;
  return int(rec.due, 0) <= tick;
}
