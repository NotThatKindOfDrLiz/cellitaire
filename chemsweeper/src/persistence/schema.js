// Save-file shape, defaults, migrations and strict validation. Pure.
// validate() and migrate() never throw on garbage: they return safe data plus notes.
import { LEARNING, FREQUENCY, REWARDS } from '../learning/config.js';
import { emptyRecord } from '../learning/scheduler.js';

export const SCHEMA_VERSION = 1;

// Board limits mirror LIMITS in src/engine/game.js (kept local so a save can be
// validated without loading the engine). Keep the two in sync.
export const BOARD_LIMITS = { minSize: 5, maxWidth: 30, maxHeight: 24, minHazards: 1, safeZone: 9 };

// Sanity caps: anything beyond these is treated as corrupt or hostile.
export const SAVE_LIMITS = {
  maxRecords: 5000,
  maxIdLength: 80,
  maxModules: 50,
  maxDiscoveries: 2000,
  maxAchievements: 500,
  maxCount: 10_000_000,          // answered, right, wrong, games won, ...
  maxTick: 1_000_000_000,
  maxDay: 1_000_000,
  maxSeed: 0xffffffff,
  maxElapsedMs: 100 * 24 * 3600 * 1000,
  maxBestTimeMs: 100 * 24 * 3600 * 1000,
};

const DIFFICULTIES = ['introductory', 'intermediate', 'advanced'];
const BOARDS = [...DIFFICULTIES, 'custom'];
const LEVELS = [1, 2, 3, 4];
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._#:-]*$/;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function defaults() {
  return {
    schema: SCHEMA_VERSION,
    settings: {
      frequency: 'balanced',
      chemLevels: [1, 2, 3, 4],
      modules: [],                 // empty = every available module
      board: 'introductory',
      custom: { width: 9, height: 9, hazards: 10 },
      noGuess: true, assisted: false, timer: true, sound: false,
      reducedMotion: 'system', theme: 'system', input: 'reveal',
    },
    learning: { tick: 0, records: {}, energy: 0, answered: 0, correct: 0 },
    game: null,
    gameMeta: { elapsedMs: 0, questionsThisGame: 0, energyEarnedThisGame: 0 },
    discoveries: {},
    achievements: {},
    stats: {
      gamesWon: Object.fromEntries(BOARDS.map((d) => [d, { assisted: 0, unassisted: 0 }])),
      gamesLost: 0,
      bestTimes: {},
    },
  };
}

// ---------- small checkers (each takes a value + fallback and records a note) ----------

// Plain objects only (what JSON.parse produces); Dates, arrays, class instances are rejected.
const isObj = (v) => {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};
const own = (o, k) => isObj(o) && Object.hasOwn(o, k);
export const safeId = (k) =>
  typeof k === 'string' && k.length > 0 && k.length <= SAVE_LIMITS.maxIdLength && !UNSAFE_KEYS.has(k) && ID_RE.test(k);

function makeCtx() {
  const notes = [];
  return {
    notes,
    note(msg) { if (notes.length < 50) notes.push(msg); else if (notes.length === 50) notes.push('More problems were found and fixed.'); },
  };
}

function intIn(ctx, path, v, min, max, fallback) {
  if (v === undefined) return fallback;
  if (typeof v !== 'number' || !Number.isFinite(v)) { ctx.note(`${path}: not a number, reset.`); return fallback; }
  let n = Math.trunc(v);
  if (n !== v) ctx.note(`${path}: rounded to a whole number.`);
  if (n < min) { ctx.note(`${path}: below ${min}, clamped.`); n = min; }
  if (n > max) { ctx.note(`${path}: above ${max}, clamped.`); n = max; }
  return n;
}

function intOrNull(ctx, path, v, min, max) {
  if (v === null || v === undefined) return null;
  return intIn(ctx, path, v, min, max, null);
}

function bool(ctx, path, v, fallback) {
  if (v === undefined) return fallback;
  if (typeof v !== 'boolean') { ctx.note(`${path}: not true/false, reset.`); return fallback; }
  return v;
}

function oneOf(ctx, path, v, allowed, fallback) {
  if (v === undefined) return fallback;
  if (!allowed.includes(v)) { ctx.note(`${path}: unknown value, reset.`); return fallback; }
  return v;
}

function noteUnknown(ctx, path, obj, known) {
  if (!isObj(obj)) return;
  const extra = Object.keys(obj).filter((k) => !known.includes(k));
  if (extra.length) ctx.note(`${path}: dropped ${extra.length} unknown field(s).`);
}

// ---------- sections ----------

function vSettings(ctx, s) {
  const d = defaults().settings;
  if (s === undefined) return d;
  if (!isObj(s)) { ctx.note('settings: invalid, reset to defaults.'); return d; }
  noteUnknown(ctx, 'settings', s, Object.keys(d));
  const out = { ...d };
  out.frequency = oneOf(ctx, 'settings.frequency', s.frequency, Object.keys(FREQUENCY), d.frequency);
  if (s.chemLevels !== undefined) {
    if (Array.isArray(s.chemLevels) && s.chemLevels.length <= 10) {
      const lv = [...new Set(s.chemLevels.filter((x) => LEVELS.includes(x)))].sort((a, b) => a - b);
      if (lv.length !== s.chemLevels.length) ctx.note('settings.chemLevels: dropped invalid levels.');
      out.chemLevels = lv.length ? lv : d.chemLevels;
    } else ctx.note('settings.chemLevels: invalid, reset.');
  }
  if (s.modules !== undefined) {
    if (Array.isArray(s.modules) && s.modules.length <= SAVE_LIMITS.maxModules) {
      const ms = [...new Set(s.modules.filter(safeId))];
      if (ms.length !== s.modules.length) ctx.note('settings.modules: dropped invalid module ids.');
      out.modules = ms;
    } else ctx.note('settings.modules: invalid, reset.');
  }
  out.board = oneOf(ctx, 'settings.board', s.board, BOARDS, d.board);
  out.custom = vCustom(ctx, s.custom, d.custom);
  for (const k of ['noGuess', 'assisted', 'timer', 'sound']) out[k] = bool(ctx, `settings.${k}`, s[k], d[k]);
  out.reducedMotion = oneOf(ctx, 'settings.reducedMotion', s.reducedMotion, ['system', 'on', 'off'], d.reducedMotion);
  out.theme = oneOf(ctx, 'settings.theme', s.theme, ['system', 'light', 'dark'], d.theme);
  out.input = oneOf(ctx, 'settings.input', s.input, ['reveal', 'flag'], d.input);
  return out;
}

function vCustom(ctx, c, d) {
  if (c === undefined) return { ...d };
  if (!isObj(c)) { ctx.note('settings.custom: invalid, reset.'); return { ...d }; }
  noteUnknown(ctx, 'settings.custom', c, ['width', 'height', 'hazards']);
  const L = BOARD_LIMITS;
  const width = intIn(ctx, 'settings.custom.width', c.width, L.minSize, L.maxWidth, d.width);
  const height = intIn(ctx, 'settings.custom.height', c.height, L.minSize, L.maxHeight, d.height);
  const hazards = intIn(ctx, 'settings.custom.hazards', c.hazards, L.minHazards, width * height - L.safeZone, Math.min(d.hazards, width * height - L.safeZone));
  return { width, height, hazards };
}


function vRecord(ctx, path, r) {
  if (!isObj(r)) return null;
  const S = SAVE_LIMITS;
  const out = emptyRecord();
  out.box = intIn(ctx, `${path}.box`, r.box, 0, LEARNING.intervals.length - 1, 0);
  out.due = intIn(ctx, `${path}.due`, r.due, 0, S.maxTick, 0);
  for (const k of ['right', 'wrong', 'lapses', 'seen']) out[k] = intIn(ctx, `${path}.${k}`, r[k], 0, S.maxCount, 0);
  out.lastTick = intOrNull(ctx, `${path}.lastTick`, r.lastTick, 0, S.maxTick);
  out.lastDay = intOrNull(ctx, `${path}.lastDay`, r.lastDay, 0, S.maxDay);
  out.lastCorrectDay = intOrNull(ctx, `${path}.lastCorrectDay`, r.lastCorrectDay, 0, S.maxDay);
  out.lastRewardTick = intOrNull(ctx, `${path}.lastRewardTick`, r.lastRewardTick, 0, S.maxTick);
  out.lastResult = r.lastResult === 'right' || r.lastResult === 'wrong' ? r.lastResult : null;
  if (r.lastResult != null && out.lastResult === null) ctx.note(`${path}.lastResult: unknown value, cleared.`);
  return out;
}

function vLearning(ctx, l) {
  const d = defaults().learning;
  if (l === undefined) return d;
  if (!isObj(l)) { ctx.note('learning: invalid, reset (progress lost).'); return d; }
  noteUnknown(ctx, 'learning', l, Object.keys(d));
  const S = SAVE_LIMITS;
  const out = { ...d, records: {} };
  out.tick = intIn(ctx, 'learning.tick', l.tick, 0, S.maxTick, 0);
  out.energy = intIn(ctx, 'learning.energy', l.energy, 0, REWARDS.maxBalance, 0);
  out.answered = intIn(ctx, 'learning.answered', l.answered, 0, S.maxCount, 0);
  out.correct = intIn(ctx, 'learning.correct', l.correct, 0, out.answered, 0);
  if (l.records !== undefined) {
    if (!isObj(l.records)) ctx.note('learning.records: invalid, reset.');
    else {
      const keys = Object.keys(l.records);
      let dropped = 0;
      let kept = 0;
      for (const k of keys) {
        if (kept >= S.maxRecords) { dropped += 1; continue; }
        const rec = safeId(k) ? vRecord(ctx, `learning.records[${k}]`, l.records[k]) : null;
        if (rec) { out.records[k] = rec; kept += 1; } else dropped += 1;
      }
      if (dropped) ctx.note(`learning.records: dropped ${dropped} invalid or excess record(s).`);
    }
  }
  return out;
}

/**
 * Structural check of a saved engine state (see architecture.md section 2).
 * Returns the cleaned state, or null if anything is wrong (the caller drops the game).
 */
export function validateGame(g) {
  if (!isObj(g)) return null;
  const L = BOARD_LIMITS;
  const isInt = Number.isInteger;
  const { width, height } = g;
  if (g.v !== 1) return null;
  if (!isInt(width) || width < L.minSize || width > L.maxWidth) return null;
  if (!isInt(height) || height < L.minSize || height > L.maxHeight) return null;
  const n = width * height;
  if (!isInt(g.hazardCount) || g.hazardCount < L.minHazards || g.hazardCount > n - L.safeZone) return null;
  if (!isInt(g.seed) || g.seed < 0 || g.seed > SAVE_LIMITS.maxSeed) return null;
  if (typeof g.noGuess !== 'boolean' || typeof g.verified !== 'boolean') return null;
  if (!['ready', 'playing', 'won', 'lost'].includes(g.status)) return null;
  if (typeof g.cells !== 'string' || g.cells.length !== n || !/^[hfr]*$/.test(g.cells)) return null;
  let hazards = null;
  if (g.hazards !== null) {
    if (!Array.isArray(g.hazards) || g.hazards.length !== g.hazardCount) return null;
    if (!g.hazards.every((i) => isInt(i) && i >= 0 && i < n)) return null;
    hazards = [...g.hazards].sort((a, b) => a - b);
    if (new Set(hazards).size !== hazards.length) return null;
  } else if (g.status !== 'ready') return null;
  const idx = (v) => v === null || (isInt(v) && v >= 0 && v < n);
  if (!idx(g.firstIndex) || !idx(g.explodedIndex)) return null;
  if (typeof g.shieldArmed !== 'boolean' || typeof g.assisted !== 'boolean') return null;
  if (!isInt(g.moves) || g.moves < 0 || g.moves > SAVE_LIMITS.maxCount) return null;
  return {
    v: 1, width, height, hazardCount: g.hazardCount, seed: g.seed, noGuess: g.noGuess, verified: g.verified,
    status: g.status, hazards, cells: g.cells, firstIndex: g.firstIndex, explodedIndex: g.explodedIndex,
    shieldArmed: g.shieldArmed, assisted: g.assisted, moves: g.moves,
  };
}

function vGameMeta(ctx, m) {
  const d = defaults().gameMeta;
  if (m === undefined) return d;
  if (!isObj(m)) { ctx.note('gameMeta: invalid, reset.'); return d; }
  noteUnknown(ctx, 'gameMeta', m, Object.keys(d));
  return {
    elapsedMs: intIn(ctx, 'gameMeta.elapsedMs', m.elapsedMs, 0, SAVE_LIMITS.maxElapsedMs, 0),
    questionsThisGame: intIn(ctx, 'gameMeta.questionsThisGame', m.questionsThisGame, 0, SAVE_LIMITS.maxCount, 0),
    energyEarnedThisGame: intIn(ctx, 'gameMeta.energyEarnedThisGame', m.energyEarnedThisGame, 0, SAVE_LIMITS.maxCount, 0),
  };
}

function vIdMap(ctx, path, m, max, check) {
  if (m === undefined) return {};
  if (!isObj(m)) { ctx.note(`${path}: invalid, reset.`); return {}; }
  const out = {};
  let dropped = 0;
  let kept = 0;
  for (const k of Object.keys(m)) {
    const v = safeId(k) && kept < max ? check(m[k]) : undefined;
    if (v === undefined) dropped += 1; else { out[k] = v; kept += 1; }
  }
  if (dropped) ctx.note(`${path}: dropped ${dropped} invalid or excess entr${dropped === 1 ? 'y' : 'ies'}.`);
  return out;
}

function vStats(ctx, s) {
  const d = defaults().stats;
  if (s === undefined) return d;
  if (!isObj(s)) { ctx.note('stats: invalid, reset.'); return d; }
  noteUnknown(ctx, 'stats', s, Object.keys(d));
  const out = { ...d, gamesWon: {}, bestTimes: {} };
  const won = isObj(s.gamesWon) ? s.gamesWon : {};
  if (s.gamesWon !== undefined && !isObj(s.gamesWon)) ctx.note('stats.gamesWon: invalid, reset.');
  noteUnknown(ctx, 'stats.gamesWon', won, BOARDS);
  for (const b of BOARDS) {
    const w = own(won, b) && isObj(won[b]) ? won[b] : {};
    out.gamesWon[b] = {
      assisted: intIn(ctx, `stats.gamesWon.${b}.assisted`, w.assisted, 0, SAVE_LIMITS.maxCount, 0),
      unassisted: intIn(ctx, `stats.gamesWon.${b}.unassisted`, w.unassisted, 0, SAVE_LIMITS.maxCount, 0),
    };
  }
  out.gamesLost = intIn(ctx, 'stats.gamesLost', s.gamesLost, 0, SAVE_LIMITS.maxCount, 0);
  if (s.bestTimes !== undefined) {
    if (!isObj(s.bestTimes)) ctx.note('stats.bestTimes: invalid, reset.');
    else {
      noteUnknown(ctx, 'stats.bestTimes', s.bestTimes, BOARDS);
      for (const b of BOARDS) {
        if (!own(s.bestTimes, b)) continue;
        const t = s.bestTimes[b];
        if (Number.isInteger(t) && t > 0 && t <= SAVE_LIMITS.maxBestTimeMs) out.bestTimes[b] = t;
        else ctx.note(`stats.bestTimes.${b}: invalid, dropped.`);
      }
    }
  }
  return out;
}

const TOP_KEYS = Object.keys(defaults());

/**
 * Strict validation of a current-schema save. Never throws.
 * Returns { data, notes }: `data` always has the full default shape; unknown keys are
 * dropped, numbers clamped, invalid parts reset. An invalid `game` is dropped (with
 * gameMeta reset) without touching learning progress.
 */
export function validate(data) {
  const ctx = makeCtx();
  try {
    if (!isObj(data)) { ctx.note('Save data is not an object; using defaults.'); return { data: defaults(), notes: ctx.notes }; }
    noteUnknown(ctx, 'save', data, TOP_KEYS);
    const out = defaults();
    out.settings = vSettings(ctx, data.settings);
    out.learning = vLearning(ctx, data.learning);
    if (data.game !== undefined && data.game !== null) {
      const g = validateGame(data.game);
      if (g) out.game = g;
      else ctx.note('game: the saved game was invalid and has been dropped (learning progress kept).');
    }
    out.gameMeta = out.game ? vGameMeta(ctx, data.gameMeta) : defaults().gameMeta;
    out.discoveries = vIdMap(ctx, 'discoveries', data.discoveries, SAVE_LIMITS.maxDiscoveries, (v) => (v === true ? true : undefined));
    out.achievements = vIdMap(ctx, 'achievements', data.achievements, SAVE_LIMITS.maxAchievements,
      (v) => (Number.isInteger(v) && v >= 0 && v <= SAVE_LIMITS.maxDay ? v : undefined));
    out.stats = vStats(ctx, data.stats);
    return { data: out, notes: ctx.notes };
  } catch {
    // Defensive: hostile objects (getters, proxies) must never crash loading.
    return { data: defaults(), notes: [...ctx.notes, 'Save data could not be read; using defaults.'] };
  }
}

/**
 * Upgrade steps: MIGRATIONS[n](data) converts a schema-n save to schema n+1.
 * To add schema 2: bump SCHEMA_VERSION, add MIGRATIONS[1] = (d) => ({ ...d, schema: 2, ... }).
 */
const MIGRATIONS = {};

/** -> { ok, data, notes }. Accepts current/older schemas; rejects newer or unknown ones safely. */
export function migrate(raw) {
  try {
    if (!isObj(raw)) return { ok: false, data: defaults(), notes: ['This is not a ChemSweeper save.'] };
    const v = raw.schema;
    if (!Number.isInteger(v) || v < 1) {
      return { ok: false, data: defaults(), notes: ['This save has no valid schema version.'] };
    }
    if (v > SCHEMA_VERSION) {
      return { ok: false, data: defaults(), notes: [`This save was made by a newer version of ChemSweeper (schema ${v}; this version reads up to ${SCHEMA_VERSION}).`] };
    }
    const notes = [];
    let cur = raw;
    for (let s = v; s < SCHEMA_VERSION; s += 1) {
      const step = MIGRATIONS[s];
      if (typeof step !== 'function') {
        return { ok: false, data: defaults(), notes: [`No upgrade path from schema ${s}.`] };
      }
      cur = step(cur);
      notes.push(`Upgraded save from schema ${s} to ${s + 1}.`);
    }
    const res = validate(cur);
    return { ok: true, data: res.data, notes: [...notes, ...res.notes] };
  } catch {
    return { ok: false, data: defaults(), notes: ['This save could not be read.'] };
  }
}
