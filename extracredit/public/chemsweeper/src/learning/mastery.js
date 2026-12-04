// Mastery stages and progress summaries. Pure and content-agnostic.
import { LEARNING } from './config.js';
import { isDue } from './scheduler.js';

/**
 * Stage of one item record, checked in this order:
 *   'new'          no record, or never answered (a skip alone does not count).
 *   'needs-review' the item lapsed: it had reached box >= needsReviewFromBox (2) at some
 *                  point and was later answered wrong (lapses > 0), it is still below
 *                  box 2, AND either its last answer was wrong or it is due now
 *                  (due is only checked when `tick` is given).
 *   'mastered'     box >= masteredBox (4).
 *   'retrieving'   box 3.
 *   'developing'   box 2.
 *   'recognising'  box 1 (answered correctly once since the last miss).
 *   'seen'         box 0: answered, but the last answer was wrong (and no lapse).
 */
export function stage(rec, tick) {
  if (!rec || !(rec.seen > 0)) return 'new';
  const box = Number.isInteger(rec.box) ? rec.box : 0;
  if (rec.lapses > 0 && box < LEARNING.needsReviewFromBox &&
      (rec.lastResult === 'wrong' || (Number.isInteger(tick) && isDue(rec, tick)))) {
    return 'needs-review';
  }
  if (box >= LEARNING.masteredBox) return 'mastered';
  if (box === 3) return 'retrieving';
  if (box === 2) return 'developing';
  if (box === 1) return 'recognising';
  return 'seen';
}

/** 0..1 estimate for one item: its box as a fraction of the mastered box. */
export function itemMastery(rec) {
  if (!rec || !(rec.seen > 0)) return 0;
  const box = Math.max(0, Number.isInteger(rec.box) ? rec.box : 0);
  return Math.min(box, LEARNING.masteredBox) / LEARNING.masteredBox;
}

function getRec(records, key) {
  return records && Object.hasOwn(records, key) ? records[key] : undefined;
}

/** Mean item mastery over the objective's item keys (0 when there are none). */
export function objectiveMastery(records, itemKeysForObjective) {
  const keys = [...new Set(itemKeysForObjective || [])];
  if (!keys.length) return 0;
  let sum = 0;
  for (const k of keys) sum += itemMastery(getRec(records, k));
  return sum / keys.length;
}

// Accepts an array of questions/pool items, an array of question files
// ({ module, questions }), or a single { questions } object.
function bankItems(bank) {
  if (!bank) return [];
  const list = Array.isArray(bank) ? bank : [bank];
  const out = [];
  for (const entry of list) {
    if (entry && Array.isArray(entry.questions)) out.push(...entry.questions);
    else if (entry) out.push(entry);
  }
  return out;
}

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const safeId = (v) => typeof v === 'string' && v.length > 0 && !UNSAFE_KEYS.has(v);

function emptyCounts() {
  return { total: 0, encountered: 0, practised: 0, mastered: 0, mastery: 0, dueCount: 0, needsReview: 0 };
}

/**
 * Progress for a Lab Notebook view.
 * curriculum: { modules: [{ id, title?, topics?: [{ id, title?, objectives?: [id | { id, title? }] }] }] }
 * bank: questions or pool items (key defaults to id). Generated items should pass their
 *       template id as `key` so all variants count as one item.
 * Per module/topic/objective: total items, encountered (answered at least once),
 * practised (answered correctly at least once), mastered (stage 'mastered'),
 * mastery (mean item mastery, 0..1), dueCount (encountered and due at `tick`),
 * needsReview (stage 'needs-review').
 */
export function summarise(records, curriculum, bank, { tick } = {}) {
  const modules = {};
  const ensure = (m, t, o, titles = {}) => {
    const mod = modules[m] ??= { ...emptyCounts(), title: titles.m ?? null, topics: {} };
    if (t == null) return;
    const top = mod.topics[t] ??= { ...emptyCounts(), title: titles.t ?? null, objectives: {} };
    if (o == null) return;
    top.objectives[o] ??= { ...emptyCounts(), title: titles.o ?? null, keys: [] };
  };
  for (const m of (curriculum && Array.isArray(curriculum.modules)) ? curriculum.modules : []) {
    if (!m || !safeId(m.id)) continue;
    ensure(m.id, null, null, { m: m.title });
    for (const t of Array.isArray(m.topics) ? m.topics : []) {
      if (!t || !safeId(t.id)) continue;
      ensure(m.id, t.id, null, { t: t.title });
      for (const o of Array.isArray(t.objectives) ? t.objectives : []) {
        const oid = typeof o === 'string' ? o : o && o.id;
        if (safeId(oid)) ensure(m.id, t.id, oid, { o: typeof o === 'object' ? o.title : null });
      }
    }
  }
  const seenKeys = new Set();
  for (const q of bankItems(bank)) {
    if (!q || !safeId(q.module) || !safeId(q.topic) || !safeId(q.objective)) continue;
    const key = typeof q.key === 'string' ? q.key : q.id;
    if (typeof key !== 'string' || seenKeys.has(key)) continue;
    seenKeys.add(key);
    ensure(q.module, q.topic, q.objective);
    modules[q.module].topics[q.topic].objectives[q.objective].keys.push(key);
  }
  const overall = emptyCounts();
  const add = (acc, rec) => {
    acc.total += 1;
    if (rec && rec.seen > 0) {
      acc.encountered += 1;
      if (Number.isInteger(tick) && isDue(rec, tick)) acc.dueCount += 1;
    }
    if (rec && rec.right > 0) acc.practised += 1;
    const s = stage(rec, tick);
    if (s === 'mastered') acc.mastered += 1;
    if (s === 'needs-review') acc.needsReview += 1;
    acc.mastery += itemMastery(rec); // summed now, divided by total below
  };
  const finish = (acc) => { acc.mastery = acc.total ? acc.mastery / acc.total : 0; };
  for (const mod of Object.values(modules)) {
    for (const top of Object.values(mod.topics)) {
      for (const obj of Object.values(top.objectives)) {
        for (const key of obj.keys) {
          const rec = getRec(records, key);
          for (const acc of [obj, top, mod, overall]) add(acc, rec);
        }
        finish(obj);
      }
      finish(top);
    }
    finish(mod);
  }
  finish(overall);
  return { modules, overall };
}
