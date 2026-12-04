// Question selection. Pure, content-agnostic and deterministic given `rng`.
import { LEARNING } from './config.js';
import { isDue } from './scheduler.js';

const EXCLUDED_REVIEW = new Set(['draft', 'retired']);

function pick(list, rng) {
  if (!list.length) return null;
  const i = Math.min(list.length - 1, Math.floor(rng.next() * list.length));
  return list[i];
}

function recOf(records, key) {
  return records && Object.hasOwn(records, key) ? records[key] : undefined;
}

const answered = (rec) => !!rec && rec.seen > 0;

/**
 * Pick the next item from `pool` (items { key, id, objective, topic, module, level, type }).
 * recent: item keys (template id for generated questions) shown most recently, oldest
 *   first; only the last recentWindow count. Ids are matched too, for convenience.
 * Steps:
 *  1. Drop recent items (by key or id). If that empties the pool, drop only the last one;
 *     if that still empties it, use the whole pool.
 *  2. Interleave: drop items with the same objective as the last shown item, if any remain.
 *  3. Priority: (a) missed & due (last answer wrong, box 0, due);
 *     (b) unseen (never answered and not waiting out a skip) with probability unseenShare,
 *         or always when nothing is due; (c) due items, lowest box first;
 *     (d) otherwise the item due soonest (ties: lowest box).
 *  4. preferTypes: within the chosen bucket, with probability preferTypeShare, narrow to
 *     items whose type is in preferTypes (if any).
 * Returns the chosen pool item, or null when the pool is empty.
 */
export function selectQuestion({ pool, records = {}, tick = 0, recent = [], rng, preferTypes = null }) {
  if (!Array.isArray(pool) || !pool.length) return null;
  const recentList = (Array.isArray(recent) ? recent : []).slice(-LEARNING.recentWindow);
  const recentSet = new Set(recentList);
  const last = recentList[recentList.length - 1];
  const isRecent = (it) => recentSet.has(it.key) || recentSet.has(it.id);
  const isLast = (it) => last !== undefined && (it.key === last || it.id === last);

  let cands = pool.filter((it) => !isRecent(it));
  if (!cands.length) cands = pool.filter((it) => !isLast(it));
  if (!cands.length) cands = pool.slice();

  const lastItem = last === undefined ? null : pool.find(isLast);
  if (lastItem && lastItem.objective != null) {
    const other = cands.filter((it) => it.objective !== lastItem.objective);
    if (other.length) cands = other;
  }

  const rec = (it) => recOf(records, it.key);
  const missedDue = cands.filter((it) => {
    const r = rec(it);
    return answered(r) && r.lastResult === 'wrong' && r.box === 0 && isDue(r, tick);
  });
  let bucket;
  if (missedDue.length) {
    bucket = missedDue;
  } else {
    const unseen = cands.filter((it) => !answered(rec(it)) && isDue(rec(it), tick));
    const due = cands.filter((it) => answered(rec(it)) && isDue(rec(it), tick));
    if (unseen.length && (!due.length || rng.next() < LEARNING.unseenShare)) {
      bucket = unseen;
    } else if (due.length) {
      const low = Math.min(...due.map((it) => rec(it).box));
      bucket = due.filter((it) => rec(it).box === low);
    } else {
      const dueOf = (it) => (rec(it) ? rec(it).due : 0);
      const boxOf = (it) => (rec(it) ? rec(it).box : 0);
      const soonest = Math.min(...cands.map(dueOf));
      const atSoonest = cands.filter((it) => dueOf(it) === soonest);
      const low = Math.min(...atSoonest.map(boxOf));
      bucket = atSoonest.filter((it) => boxOf(it) === low);
    }
  }

  if (Array.isArray(preferTypes) && preferTypes.length) {
    const preferred = bucket.filter((it) => preferTypes.includes(it.type));
    if (preferred.length && preferred.length < bucket.length && rng.next() < LEARNING.preferTypeShare) {
      bucket = preferred;
    }
  }
  return pick(bucket, rng);
}

function bankQuestions(bank) {
  if (!bank) return [];
  const list = Array.isArray(bank) ? bank : [bank];
  const out = [];
  for (const entry of list) {
    if (entry && Array.isArray(entry.questions)) out.push(...entry.questions);
    else if (entry) out.push(entry);
  }
  return out;
}

const allows = (filter, value) => !Array.isArray(filter) || !filter.length || filter.includes(value);

/**
 * Build a selection pool from the question bank and the template list.
 * bank: an array of questions, an array of question files ({ module, questions }), or one file.
 * Filters (each optional; missing or empty = no filter): modules, topics, levels, types.
 * Questions/templates with review 'draft' or 'retired' are excluded. Templates should
 * declare `type`; one without a type is excluded whenever a types filter is set.
 * Item: { key, id, objective, topic, module, level, type, source: 'bank'|'template', question|template }.
 * Template items use the template id as both key and id (variants share one record).
 * Duplicate keys keep the first occurrence.
 */
export function buildPool(bank, templates, { modules, topics, levels, types } = {}) {
  const out = [];
  const keys = new Set();
  const consider = (src, source) => {
    if (!src || typeof src.id !== 'string' || keys.has(src.id)) return;
    if (EXCLUDED_REVIEW.has(src.review)) return;
    if (!allows(modules, src.module) || !allows(topics, src.topic) || !allows(levels, src.level)) return;
    const type = src.type ?? null;
    if (!allows(types, type)) return;
    keys.add(src.id);
    out.push({
      key: src.id, id: src.id, objective: src.objective, topic: src.topic, module: src.module,
      level: src.level, type, source, [source === 'bank' ? 'question' : 'template']: src,
    });
  };
  for (const q of bankQuestions(bank)) consider(q, 'bank');
  for (const t of Array.isArray(templates) ? templates : []) consider(t, 'template');
  return out;
}
