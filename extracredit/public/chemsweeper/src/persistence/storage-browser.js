// localStorage adapter. The ONLY module allowed to touch localStorage.
// createStorage(backend) takes anything with getItem/setItem/removeItem (tests pass a fake);
// the default exports use window.localStorage, looked up lazily and failing soft
// (private mode, disabled storage, quota errors) so the game still runs without saving.
import { defaults, migrate, validate } from './schema.js';

export const SAVE_KEY = 'chemsweeper.save';
export const CORRUPT_KEY = 'chemsweeper.save.corrupt';
const PROBE_KEY = 'chemsweeper.probe';
export const MAX_SAVE_CHARS = 1024 * 1024; // matches the import cap in transfer.js

export function createStorage(backend) {
  const get = typeof backend === 'function' ? backend : () => backend;
  let lastNotes = [];

  function store() {
    try {
      const s = get();
      return s && typeof s.getItem === 'function' && typeof s.setItem === 'function' ? s : null;
    } catch {
      return null;
    }
  }

  function storageAvailable() {
    const s = store();
    if (!s) return false;
    try {
      s.setItem(PROBE_KEY, '1');
      s.removeItem(PROBE_KEY);
      return true;
    } catch {
      return false;
    }
  }

  function keepCorrupt(s, raw) {
    try { s.setItem(CORRUPT_KEY, raw); } catch { /* full or unavailable: nothing more we can do */ }
  }

  /** -> { data, notes, corrupt } */
  function loadSaveReport() {
    const s = store();
    if (!s) return { data: defaults(), notes: ['Saving is unavailable in this browser.'], corrupt: false };
    let raw;
    try { raw = s.getItem(SAVE_KEY); } catch { return { data: defaults(), notes: ['Saving is unavailable in this browser.'], corrupt: false }; }
    if (raw == null) return { data: defaults(), notes: [], corrupt: false };
    if (typeof raw !== 'string' || raw.length > MAX_SAVE_CHARS) {
      keepCorrupt(s, String(raw).slice(0, MAX_SAVE_CHARS));
      return { data: defaults(), notes: ['The save was too large or unreadable; started fresh (a copy was kept).'], corrupt: true };
    }
    let parsed;
    try { parsed = JSON.parse(raw); } catch {
      keepCorrupt(s, raw);
      return { data: defaults(), notes: ['The save was damaged; started fresh (a copy was kept).'], corrupt: true };
    }
    const res = migrate(parsed);
    if (!res.ok) {
      keepCorrupt(s, raw);
      return { data: defaults(), notes: [...res.notes, 'Started fresh (a copy of the old save was kept).'], corrupt: true };
    }
    return { data: res.data, notes: res.notes, corrupt: false };
  }

  function loadSave() {
    const r = loadSaveReport();
    lastNotes = r.notes;
    return r.data;
  }

  /** Validates, then writes. Returns true on success, false if storage failed. */
  function writeSave(data) {
    const s = store();
    if (!s) return false;
    try {
      s.setItem(SAVE_KEY, JSON.stringify(validate(data).data));
      return true;
    } catch {
      return false;
    }
  }

  function clearSave() {
    const s = store();
    if (!s) return false;
    try {
      s.removeItem(SAVE_KEY);
      return true;
    } catch {
      return false;
    }
  }

  return { loadSave, loadSaveReport, writeSave, clearSave, storageAvailable, lastLoadNotes: () => lastNotes };
}

const browser = createStorage(() => globalThis.localStorage);

export const loadSave = browser.loadSave;
export const loadSaveReport = browser.loadSaveReport;
export const writeSave = browser.writeSave;
export const clearSave = browser.clearSave;
export const storageAvailable = browser.storageAvailable;
