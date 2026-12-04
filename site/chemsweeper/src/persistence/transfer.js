// Export / import of save data as human-readable JSON. Pure: never touches storage,
// never evaluates the text (JSON.parse only), validates everything via schema.js.
import { SCHEMA_VERSION, migrate } from './schema.js';

export const APP_NAME = 'ChemSweeper';
export const MAX_IMPORT_BYTES = 1024 * 1024; // 1 MB

/**
 * data: a save object. appVersion: string. now: ms since epoch (number) or a Date, passed in
 * by the caller. -> pretty JSON:
 * { app: 'ChemSweeper', exportedAt, schema, appVersion, note, save: { ...data } }
 */
export function exportText(data, { appVersion = 'unknown', now } = {}) {
  let exportedAt = null;
  const d = now instanceof Date ? now : (Number.isFinite(now) ? new Date(now) : null);
  if (d && !Number.isNaN(d.getTime())) exportedAt = d.toISOString();
  const doc = {
    app: APP_NAME,
    exportedAt,
    schema: SCHEMA_VERSION,
    appVersion: String(appVersion),
    note: 'ChemSweeper progress file. Import it from the Settings menu to restore your progress.',
    save: data,
  };
  return JSON.stringify(doc, null, 2) + '\n';
}

function byteLength(text) {
  return new TextEncoder().encode(text).length;
}

/**
 * -> { ok, data, notes }. Accepts an exported file (with header) or a bare save object.
 * Rejects text over 1 MB, non-JSON, other apps' files and newer schemas.
 * On failure `data` is null so the caller keeps the current save.
 */
export function importText(text) {
  if (typeof text !== 'string') return { ok: false, data: null, notes: ['Nothing to import.'] };
  // Each UTF-16 code unit is at least one UTF-8 byte, so check length first (cheap).
  if (text.length > MAX_IMPORT_BYTES || byteLength(text) > MAX_IMPORT_BYTES) {
    return { ok: false, data: null, notes: ['That file is too large to be a ChemSweeper save (limit 1 MB).'] };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, data: null, notes: ['That is not valid JSON, so it cannot be a ChemSweeper save.'] };
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, data: null, notes: ['That file does not contain a ChemSweeper save.'] };
  }
  const notes = [];
  let save = parsed;
  if (Object.hasOwn(parsed, 'app') || Object.hasOwn(parsed, 'save')) {
    if (parsed.app !== APP_NAME) return { ok: false, data: null, notes: ['That file was not made by ChemSweeper.'] };
    save = parsed.save;
    if (Number.isInteger(parsed.schema) && save && typeof save === 'object' && save.schema !== parsed.schema) {
      notes.push('The file header and the save disagree about the schema version; using the save’s own.');
    }
  }
  const res = migrate(save);
  if (!res.ok) return { ok: false, data: null, notes: [...notes, ...res.notes] };
  return { ok: true, data: res.data, notes: [...notes, ...res.notes] };
}
