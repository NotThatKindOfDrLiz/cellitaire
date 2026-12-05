// Save data: plain JSON in localStorage under one key. Everything stays in the browser.
// `normalise` repairs anything missing or malformed so a bad save never breaks the game.

export const SAVE_KEY = 'expedition.save';
export const SAVE_VERSION = 1;
export const START_HINTS = 3;
export const MAX_HINTS = 99;
export const JOURNEY_LEVELS = 42; // regions 1-6, played in order
export const OPEN_REGIONS = [7];   // played beside the journey, open from the start

export function newSave() {
  return {
    version: SAVE_VERSION,
    unlocked: 0,            // index of the furthest journey level the player may play (0-41); 42 = journey finished
    open: {},               // open region -> rooms finished in order (0-7); open regions are playable from the start
    stars: {},              // level index -> best stars (1-3)
    best: {},               // level index -> fewest moves
    hints: START_HINTS,
    introsSeen: [],         // region numbers whose story intro has been shown
    finished: false,
    learning: { tick: 0, records: {}, recent: [], answered: 0, correct: 0 },
  };
}

const int = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);

export function normalise(raw, levelCount) {
  const s = newSave();
  if (!raw || typeof raw !== 'object') return s;
  s.unlocked = int(raw.unlocked, 0, Math.min(levelCount, JOURNEY_LEVELS), 0);
  for (const r of OPEN_REGIONS) { const v = int(raw.open?.[r], 0, 7, 0); if (v) s.open[r] = v; }
  for (const [k, v] of Object.entries(raw.stars || {})) if (int(Number(k), 0, levelCount - 1, -1) >= 0 && int(v, 1, 3, 0)) s.stars[k] = v;
  for (const [k, v] of Object.entries(raw.best || {})) if (int(Number(k), 0, levelCount - 1, -1) >= 0 && int(v, 1, 100000, 0)) s.best[k] = v;
  s.hints = int(raw.hints, 0, MAX_HINTS, START_HINTS);
  s.introsSeen = Array.isArray(raw.introsSeen) ? raw.introsSeen.filter(n => int(n, 1, 7, 0)) : [];
  s.finished = raw.finished === true;
  const L = raw.learning || {};
  s.learning.tick = int(L.tick, 0, 1e9, 0);
  s.learning.answered = int(L.answered, 0, 1e9, 0);
  s.learning.correct = int(L.correct, 0, s.learning.answered, 0);
  s.learning.recent = Array.isArray(L.recent) ? L.recent.filter(x => typeof x === 'string').slice(-20) : [];
  if (L.records && typeof L.records === 'object') {
    for (const [id, r] of Object.entries(L.records)) {
      if (!/^c[1-7]-\d{3}$/.test(id) || !r || typeof r !== 'object') continue;
      s.learning.records[id] = {
        box: int(r.box, 0, 5, 0), due: int(r.due, 0, 1e9, 0), right: int(r.right, 0, 1e9, 0), wrong: int(r.wrong, 0, 1e9, 0),
        seen: int(r.seen, 0, 1e9, 0), lastTick: Number.isInteger(r.lastTick) ? r.lastTick : null,
        lastCorrectDay: Number.isInteger(r.lastCorrectDay) ? r.lastCorrectDay : null,
        lastResult: r.lastResult === 'right' || r.lastResult === 'wrong' ? r.lastResult : null,
      };
    }
  }
  return s;
}

export function load(storage, levelCount) {
  try { return normalise(JSON.parse(storage.getItem(SAVE_KEY) || 'null'), levelCount); } catch { return newSave(); }
}

export function store(storage, save) {
  try { storage.setItem(SAVE_KEY, JSON.stringify(save)); return true; } catch { return false; }
}

/** Stars for a finished room: 3 at or under par, 2 within 1.5x par, else 1. Using a hint caps it at 2. */
export function starsFor(moves, par, usedHint) {
  const s = moves <= par ? 3 : moves <= Math.ceil(par * 1.5) ? 2 : 1;
  return usedHint ? Math.min(s, 2) : s;
}
