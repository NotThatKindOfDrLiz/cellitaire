// Number parsing, significant figures and tolerance checking. Pure module.
//
// Accepted input forms:
//   1.00   -3   .5   +2.5   6.02e23   6.02E23   6.02e-3
//   6.02 x 10^23   6.02×10^23   6.02*10^23   6.02 X 10^23   6.02 × 10^-3   6.02 × 10^{-3}   6.02·10^23
//   1 000 000   1 000.5   (regular, thin, narrow no-break or no-break spaces as thousands separators)
// Commas are rejected with a message (1,5 could mean 1.5 or 15; 1,000 could mean 1000 or 1.000).

const SPACES = /[    ]/;
const MAX_LENGTH = 60;

function normaliseMinus(s) {
  return s.replace(/[−–—]/g, '-');
}

/** Parse a plain decimal mantissa (may contain thousands-separator spaces). */
function parseMantissa(raw) {
  const s = raw.trim();
  if (s === '') return { ok: false, error: 'Type a number.' };
  const m = /^([+-]?)\s*(.*)$/.exec(s);
  const sign = m[1];
  let body = m[2];
  if (SPACES.test(body)) {
    // Thousands separators: groups of exactly 3 digits after the first group of 1–3.
    const grouped = /^(\d{1,3}(?:[    ]\d{3})+)(\.\d*)?$/.exec(body);
    if (!grouped) {
      return { ok: false, error: 'There is a space in an unexpected place. Spaces can only separate groups of three digits, like 1 000 000.' };
    }
    body = grouped[1].replace(/[    ]/g, '') + (grouped[2] || '');
  }
  if (!/^(\d+\.?\d*|\.\d+)$/.test(body)) return null;
  return { ok: true, sign, digits: body };
}

function commaMessage(s) {
  const m = /^[+-]?(\d+),(\d+)$/.exec(s.trim());
  if (m && m[2].length !== 3) {
    return `Use a full stop for the decimal point: write ${m[1]}.${m[2]} rather than ${m[1]},${m[2]}.`;
  }
  if (m) {
    return `Please don't use a comma: "${s.trim()}" could mean ${m[1]}${m[2]} or ${m[1]}.${m[2]}. Write ${m[1]}${m[2]} (or use a space: ${m[1]} ${m[2]}), or ${m[1]}.${m[2]}.`;
  }
  return 'Please don\'t use commas in numbers. Use a full stop for the decimal point, and spaces (or nothing) between groups of thousands.';
}

/** Count significant figures in a plain decimal string like '0.00120' or '1200' (no sign, no exponent). */
function sigFigsOfDigits(digits) {
  const hasPoint = digits.includes('.');
  const all = digits.replace('.', '');
  const stripped = all.replace(/^0+/, '');
  if (stripped === '') {
    // The value is zero. '0' -> 1; '0.00' -> 2 (digits after the point).
    const after = hasPoint ? digits.split('.')[1].length : 0;
    return { min: Math.max(1, after), max: Math.max(1, after) };
  }
  if (hasPoint) return { min: stripped.length, max: stripped.length };
  const noTrail = stripped.replace(/0+$/, '');
  // '1200' is ambiguous (2, 3 or 4). Treat as the minimum, but remember the maximum.
  return { min: noTrail.length, max: stripped.length };
}

function splitScientific(s) {
  // 6.02 x 10^23, 6.02×10^-3, 6.02*10^{23}
  const times = /^(.*?)\s*[x×X*·⋅]\s*10\s*\^\s*(\{\s*[+-]?\s*\d+\s*\}|[+-]?\s*\d+)$/.exec(s);
  if (times) {
    const exp = times[2].replace(/[{}\s]/g, '');
    return { mantissa: times[1], exponent: Number(exp), form: 'times' };
  }
  const e = /^(.*?\d\.?)[eE]([+-]?\d+)$/.exec(s);
  if (e) return { mantissa: e[1], exponent: Number(e[2]), form: 'e' };
  return { mantissa: s, exponent: 0, form: 'plain' };
}

/**
 * parseNumber('6.02 × 10^23') -> { ok: true, value: 6.02e23, sigFigs: 3, sigFigsMax: 3, text: '6.02e23' }
 * On failure -> { ok: false, error }
 */
export function parseNumber(text) {
  if (typeof text === 'number' && Number.isFinite(text)) text = String(text);
  if (typeof text !== 'string') return { ok: false, error: 'Type a number.' };
  const s = normaliseMinus(text).trim();
  if (s === '') return { ok: false, error: 'Type a number.' };
  if (s.length > MAX_LENGTH) return { ok: false, error: 'That number is too long.' };
  if (s.includes(',')) return { ok: false, error: commaMessage(s) };

  if (/^[+-]?(\d|\.\d)[\d.\s]*[A-DF-WYZa-df-wyz%°µ/]/.test(s)) {
    return { ok: false, error: 'Type just the number. The unit is already shown next to the box.' };
  }
  const sci = splitScientific(s);
  if (sci.form !== 'plain' && sci.mantissa.trim() === '') {
    return { ok: false, error: 'Put a number before the "× 10^" part, for example 1 × 10^-3.' };
  }
  const man = parseMantissa(sci.mantissa);
  if (man === null || !man.ok) {
    if (man && !man.ok) return man;
    if (/^\s*10\s*\^/.test(s)) return { ok: false, error: 'Write powers of ten with a number in front, for example 1 × 10^23.' };
    return { ok: false, error: `"${text.trim()}" isn't a number I can read. Try a form like 0.25, 2.5e-3 or 2.5 × 10^-3.` };
  }
  const normalised = `${man.sign === '-' ? '-' : ''}${man.digits}${sci.exponent ? `e${sci.exponent}` : ''}`;
  const value = Number(normalised);
  if (!Number.isFinite(value)) return { ok: false, error: 'That number is too large.' };
  const sf = sigFigsOfDigits(man.digits);
  return { ok: true, value, sigFigs: sf.min, sigFigsMax: sf.max, text: normalised };
}

/** Significant figures in a typed number. '1200' -> 2 (ambiguous; minimum taken). Returns null if not a number. */
export function countSigFigs(text) {
  const p = parseNumber(text);
  return p.ok ? p.sigFigs : null;
}

/**
 * Format a value to n significant figures for display, using '× 10^{k}' markup for very large/small values.
 * formatNumber(0.25, 3) -> '0.250'; formatNumber(6.022e23*2, 3) -> '1.20 × 10^{24}'
 */
export function formatNumber(value, n) {
  if (!Number.isFinite(value)) return String(value);
  if (value === 0) return n && n > 1 ? `0.${'0'.repeat(n - 1)}` : '0';
  if (!n) {
    const rounded = Number(value.toPrecision(12));
    const exp = Math.floor(Math.log10(Math.abs(rounded)));
    if (exp >= 6 || exp <= -5) {
      const [m, e] = rounded.toExponential().split('e');
      return `${m} × 10^{${Number(e)}}`;
    }
    return String(rounded);
  }
  const exp = Math.floor(Math.log10(Math.abs(Number(value.toPrecision(n)))));
  if (exp >= 6 || exp <= -5) {
    const [m, e] = value.toExponential(n - 1).split('e');
    return `${m} × 10^{${Number(e)}}`;
  }
  return value.toPrecision(n).replace(/e\+?(-?\d+)$/, (_, e) => ` × 10^{${e}}`);
}

/**
 * checkNumeric('0.25', { answer: 0.25, tolerance: { rel: 0.01 }, sigFigs: { n: 3, mode: 'advise' } })
 * -> { correct, value, closeness: 'exact'|'within'|'off', sigFigNote?, error?, hint? }
 */
export function checkNumeric(inputText, { answer, tolerance, sigFigs } = {}) {
  const p = parseNumber(inputText);
  if (!p.ok) return { correct: false, value: null, closeness: 'off', error: p.error };
  const value = p.value;
  const diff = Math.abs(value - answer);
  const scale = Math.max(Math.abs(answer), Number.MIN_VALUE);
  let allowed;
  if (tolerance && typeof tolerance.abs === 'number') allowed = tolerance.abs;
  else if (tolerance && typeof tolerance.rel === 'number') allowed = tolerance.rel * Math.abs(answer);
  else allowed = 1e-9 * Math.abs(answer);
  const exact = diff <= 1e-12 * Math.max(1, Math.abs(answer)) || diff / scale <= 1e-12;
  const within = exact || diff <= allowed * (1 + 1e-9) + 1e-15;
  const out = { correct: within, value, closeness: exact ? 'exact' : within ? 'within' : 'off' };

  if (!within && answer !== 0 && value !== 0) {
    const ratio = value / answer;
    const k = Math.round(Math.log10(Math.abs(ratio)));
    if (k !== 0 && Math.abs(Math.abs(ratio) / 10 ** k - 1) <= Math.max(tolerance?.rel ?? 0.01, 0.01)) {
      out.hint = 'Your digits look right, but the answer is out by a power of ten. Check your unit conversions and your powers of ten.';
    } else if (Math.abs(ratio + 1) <= Math.max(tolerance?.rel ?? 0.01, 0.01)) {
      out.hint = 'The size is right, but the sign is not.';
    }
  }

  if (sigFigs && typeof sigFigs.n === 'number') {
    const n = sigFigs.n;
    const matches = n >= p.sigFigs && n <= p.sigFigsMax;
    if (!matches) {
      const have = p.sigFigs === p.sigFigsMax ? `${p.sigFigs}` : `${p.sigFigs} to ${p.sigFigsMax}`;
      out.sigFigNote = `Your answer has ${have} significant figure${have === '1' ? '' : 's'}; give it to ${n} significant figure${n === 1 ? '' : 's'}${within ? `, for example ${formatNumber(value, n)}` : ''}.`;
      if (sigFigs.mode === 'require') out.correct = false;
    }
  }
  return out;
}
