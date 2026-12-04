// Teacher share links: ?topics=bonding,moles&level=2,3&freq=study&board=introductory&noguess=1&mode=study
// Only whitelisted public identifiers are accepted. No personal data is ever read from or written to links.

const FREQS = ['classic', 'casual', 'balanced', 'study'];
const BOARDS = ['introductory', 'intermediate', 'advanced'];
const MAX_PARAM = 400;

/**
 * @param {string} search  location.search
 * @param {string[]} moduleIds  known module ids
 * @returns {{ config: object|null, ignored: string[] }}
 */
export function parseShareConfig(search, moduleIds) {
  const ignored = [];
  if (typeof search !== 'string' || search.length < 2) return { config: null, ignored };
  if (search.length > MAX_PARAM * 4) return { config: null, ignored: ['link too long'] };
  let params;
  try { params = new URLSearchParams(search); } catch { return { config: null, ignored: ['unreadable link'] }; }
  const config = {};
  const known = new Set(moduleIds);
  for (const [key, raw] of params) {
    const value = String(raw).slice(0, MAX_PARAM);
    switch (key) {
      case 'topics': {
        const ids = value.split(',').map(s => s.trim()).filter(Boolean);
        const ok = [...new Set(ids.filter(id => known.has(id)))];
        ids.filter(id => !known.has(id)).forEach(id => ignored.push(`topic “${id.slice(0, 40)}”`));
        if (ok.length) config.modules = ok;
        break;
      }
      case 'level': {
        const lv = [...new Set(value.split(',').map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 4))].sort();
        if (lv.length) config.chemLevels = lv; else ignored.push('level');
        break;
      }
      case 'freq': if (FREQS.includes(value)) config.frequency = value; else ignored.push('freq'); break;
      case 'board': if (BOARDS.includes(value)) config.board = value; else ignored.push('board'); break;
      case 'noguess': if (value === '1' || value === '0') config.noGuess = value === '1'; else ignored.push('noguess'); break;
      case 'mode': if (value === 'study' || value === 'play') config.mode = value; else ignored.push('mode'); break;
      default: ignored.push(key.slice(0, 40));
    }
  }
  return { config: Object.keys(config).length ? config : null, ignored };
}

/** Build a share link query string from settings-like input (for the teacher link builder). */
export function buildShareQuery({ modules = [], chemLevels = [], frequency, board, noGuess, mode } = {}) {
  const p = new URLSearchParams();
  if (modules.length) p.set('topics', modules.join(','));
  if (chemLevels.length && chemLevels.length < 4) p.set('level', chemLevels.join(','));
  if (frequency) p.set('freq', frequency);
  if (board) p.set('board', board);
  if (noGuess !== undefined) p.set('noguess', noGuess ? '1' : '0');
  if (mode) p.set('mode', mode);
  return p.toString();
}
