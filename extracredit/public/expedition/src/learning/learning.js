// Question scheduling (Leitner boxes, advanced per question answered = per "tick"), checking
// and selection. Pure: no DOM, no storage. Adapted from ChemSweeper's learning engine.

export const LEARNING = {
  intervals: [2, 5, 12, 30, 70, 150], // ticks until due again, by box (box 0 = just missed)
  minDaysForBox: { 3: 1, 4: 3, 5: 7 }, // reaching these boxes also needs days since the last correct answer
  masteredBox: 3,
  recentWindow: 6,                     // avoid repeating any of the last N questions
};

export function emptyRecord() {
  return { box: 0, due: 0, right: 0, wrong: 0, seen: 0, lastTick: null, lastCorrectDay: null, lastResult: null };
}

export function recordAnswer(rec, { correct, tick, day }) {
  const r = { ...emptyRecord(), ...(rec || {}) };
  r.seen += 1;
  r.lastTick = tick;
  if (!correct) {
    r.wrong += 1; r.box = 0; r.due = tick + LEARNING.intervals[0]; r.lastResult = 'wrong';
    return r;
  }
  let target = Math.min(r.box + 1, LEARNING.intervals.length - 1);
  const minDays = LEARNING.minDaysForBox[target];
  if (minDays != null && r.lastCorrectDay != null && (day == null || day - r.lastCorrectDay < minDays)) target = r.box;
  r.box = target;
  r.due = tick + LEARNING.intervals[target];
  r.right += 1;
  r.lastResult = 'right';
  if (day != null) r.lastCorrectDay = day;
  return r;
}

/** Check an answer. `given` is a choice index (qcm/raisonnement), a boolean (vf), or an array of step texts (ordre). */
export function checkAnswer(q, given) {
  switch (q.type) {
    case 'qcm': case 'raisonnement': return given === q.answer;
    case 'vf': return given === q.vrai;
    case 'ordre': return Array.isArray(given) && given.length === q.steps.length && given.every((s, i) => s === q.steps[i]);
    default: return false;
  }
}

/**
 * Pick the next question.
 * - chapters: the chapters allowed (unlocked so far); `focus` is the current region's chapter.
 * - Priority: a missed question that is due again (any allowed chapter) > an unseen question from
 *   the focus chapter (easier levels first) > a due question from the focus chapter > the
 *   least-recently-seen allowed question. Never one of the last `recentWindow` asked.
 */
export function pickQuestion(questions, records, { chapters, focus, tick, recent = [], rng = Math.random }) {
  const allowed = questions.filter(q => chapters.includes(q.chapter));
  if (!allowed.length) return null;
  const avoid = new Set(recent.slice(-LEARNING.recentWindow));
  const pool = allowed.filter(q => !avoid.has(q.id));
  const usable = pool.length ? pool : allowed;
  const rec = (q) => records[q.id];
  const pickFrom = (list) => list[Math.floor(rng() * list.length)];

  const missedDue = usable.filter(q => rec(q)?.lastResult === 'wrong' && rec(q).due <= tick);
  if (missedDue.length) return pickFrom(missedDue);
  const unseen = usable.filter(q => q.chapter === focus && !rec(q));
  if (unseen.length) {
    const minLevel = Math.min(...unseen.map(q => q.level));
    // mostly the easiest remaining level, sometimes one level up for variety
    const level = rng() < 0.75 ? minLevel : Math.min(3, minLevel + 1);
    const atLevel = unseen.filter(q => q.level === level);
    return pickFrom(atLevel.length ? atLevel : unseen.filter(q => q.level === minLevel));
  }
  const focusDue = usable.filter(q => q.chapter === focus && rec(q) && rec(q).due <= tick);
  if (focusDue.length) return pickFrom(focusDue);
  const anyDue = usable.filter(q => !rec(q) || rec(q).due <= tick);
  if (anyDue.length) return pickFrom(anyDue);
  return usable.slice().sort((a, b) => (rec(a)?.lastTick ?? -1) - (rec(b)?.lastTick ?? -1))[0];
}

/** Per-chapter progress for the notebook: seen, mastered, total. */
export function chapterStats(questions, records, chapter) {
  const qs = questions.filter(q => q.chapter === chapter);
  let seen = 0, mastered = 0, toReview = 0;
  for (const q of qs) {
    const r = records[q.id];
    if (!r) continue;
    seen++;
    if (r.box >= LEARNING.masteredBox) mastered++;
    if (r.lastResult === 'wrong') toReview++;
  }
  return { total: qs.length, seen, mastered, toReview };
}
