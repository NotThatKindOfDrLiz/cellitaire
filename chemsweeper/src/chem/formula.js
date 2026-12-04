// Chemical formula parsing. Pure module.
//
// Accepted forms:
//   H2O  Ca(OH)2  K4[Fe(CN)6]  CuSO4·5H2O  CuSO4*5H2O  SO4^2-  Fe^3+  NH4^+  e^-
// Element symbols are case-sensitive ('Co' cobalt, 'CO' carbon + oxygen, 'co' is an error).
// Charges must be written after '^' with the number before the sign: ^2-  ^+  ^3+  (or ^{2-}).

const SYMBOL_LIST = (
  'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr ' +
  'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu ' +
  'Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr ' +
  'Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'
).split(' ');

export const SYMBOLS = new Set(SYMBOL_LIST);

const MAX_DEPTH = 8;
const MAX_LENGTH = 100;
const MINUS_CHARS = /[−–—]/g; // − – — typed instead of '-'

/**
 * Parse the charge written after '^'. Returns { ok, charge } or { ok:false, error }.
 * Accepts '2-', '+', '-', '3+', '{2-}'. Rejects '+2' style (sign first) with a hint.
 */
function parseCharge(raw, whole) {
  let s = raw.trim();
  if (s.startsWith('{') && s.endsWith('}')) s = s.slice(1, -1).trim();
  const m = /^(\d*)([+-])$/.exec(s);
  if (m) {
    if (m[1] === '0') return { ok: false, error: `A charge of 0 isn't written. Leave the ^ part off "${whole}".` };
    if (m[1].startsWith('0')) return { ok: false, error: `The charge "${raw}" has an extra zero at the start.` };
    const size = m[1] === '' ? 1 : Number(m[1]);
    return { ok: true, charge: m[2] === '-' ? -size : size };
  }
  const flipped = /^([+-])(\d+)$/.exec(s);
  if (flipped) {
    return { ok: false, error: `Write the number before the sign in a charge: ^${flipped[2]}${flipped[1]} rather than ^${s}.` };
  }
  if (s === '') return { ok: false, error: `Nothing follows the ^ in "${whole}". A charge looks like ^2- or ^+.` };
  return { ok: false, error: `"${raw}" isn't a charge I recognise. Charges look like ^+, ^2-, or ^3+.` };
}

/**
 * Parse one formula unit (no dots, no charge) into element counts.
 * Recursive descent over parentheses and square brackets.
 */
function parseUnit(s) {
  let i = 0;
  const closer = { '(': ')', '[': ']' };

  function readCount() {
    const start = i;
    while (i < s.length && s[i] >= '0' && s[i] <= '9') i++;
    if (start === i) return 1;
    const digits = s.slice(start, i);
    if (digits[0] === '0') {
      throw new Error(digits === '0'
        ? 'A subscript of 0 means none of that atom. Leave it out instead.'
        : `The number ${digits} starts with a zero. Check the subscript.`);
    }
    return Number(digits);
  }

  function group(depth, expectClose) {
    const counts = {};
    let sawAtom = false;
    while (i < s.length) {
      const ch = s[i];
      if (ch === ')' || ch === ']') {
        if (!expectClose) throw new Error(`There's a "${ch}" without a matching opening bracket.`);
        if (ch !== expectClose) throw new Error(`The brackets don't match: expected "${expectClose}" but found "${ch}".`);
        if (!sawAtom) throw new Error('There is an empty pair of brackets.');
        return counts;
      }
      if (ch === '(' || ch === '[') {
        if (depth >= MAX_DEPTH) throw new Error('Too many brackets inside brackets.');
        i++;
        const inner = group(depth + 1, closer[ch]);
        i++; // skip closer
        const n = readCount();
        for (const [el, c] of Object.entries(inner)) counts[el] = (counts[el] || 0) + c * n;
        sawAtom = true;
        continue;
      }
      if (ch >= 'A' && ch <= 'Z') {
        const two = s.slice(i, i + 2);
        let sym;
        if (two.length === 2 && two[1] >= 'a' && two[1] <= 'z') {
          if (SYMBOLS.has(two)) sym = two;
          else if (SYMBOLS.has(ch)) {
            throw new Error(`"${two}" isn't an element symbol. If you meant ${ch} followed by another element, the second symbol needs a capital letter.`);
          } else {
            throw new Error(`"${two}" isn't an element symbol.`);
          }
        } else if (SYMBOLS.has(ch)) {
          sym = ch;
        } else {
          throw new Error(`"${ch}" isn't an element symbol.`);
        }
        i += sym.length;
        const n = readCount();
        counts[sym] = (counts[sym] || 0) + n;
        sawAtom = true;
        continue;
      }
      if (ch >= 'a' && ch <= 'z') {
        const word = /^[a-z]+/.exec(s.slice(i))[0];
        const cap = word[0].toUpperCase() + word.slice(1, 2);
        let hint = '';
        if (word.length >= 2 && SYMBOLS.has(cap)) {
          hint = ` For example, "${cap}" is an element; capitals matter, so "${cap}" and "${word.slice(0, 2).toUpperCase()}" mean different things.`;
        }
        throw new Error(`Element symbols start with a capital letter, so "${word}" can't be read.${hint}`);
      }
      if (ch >= '0' && ch <= '9') {
        throw new Error('A number must come straight after an element symbol or a closing bracket.');
      }
      if (ch === ' ') throw new Error('Remove the spaces from inside the formula.');
      if (ch === '+' || ch === '-') {
        throw new Error('To show a charge, use ^ followed by the charge, for example SO4^2- or Na^+.');
      }
      throw new Error(`The character "${ch}" can't be used in a formula.`);
    }
    if (expectClose) throw new Error(`A bracket was opened but not closed. Add "${expectClose}".`);
    if (!sawAtom) throw new Error('This part of the formula is empty.');
    return counts;
  }

  const counts = group(0, null);
  return counts;
}

/**
 * parseFormula('Ca(OH)2') -> { ok: true, elements: { Ca: 1, O: 2, H: 2 }, charge: 0 }
 * parseFormula('e^-')     -> { ok: true, elements: {}, charge: -1, electron: true }
 * On failure -> { ok: false, error: 'student-friendly message' }
 */
export function parseFormula(text) {
  if (typeof text !== 'string') return { ok: false, error: 'Type a formula.' };
  let s = text.trim().replace(MINUS_CHARS, '-');
  if (s === '') return { ok: false, error: 'Type a formula.' };
  if (s.length > MAX_LENGTH) return { ok: false, error: 'That formula is too long.' };

  // Split off the charge.
  let charge = 0;
  const caret = s.indexOf('^');
  if (caret === 0) return { ok: false, error: 'A formula has to start with an element symbol.' };
  if (caret > 0) {
    const ch = parseCharge(s.slice(caret + 1), s);
    if (!ch.ok) return ch;
    charge = ch.charge;
    s = s.slice(0, caret).trim();
    if (s.includes('^')) return { ok: false, error: 'A formula can only have one charge (one ^).' };
  } else if (/[A-Za-z)\]]\d*[+-]$/.test(s)) {
    // Don't guess: 'SO42-' could mean SO4^2- or SO^42-.
    return { ok: false, error: 'To show a charge, put ^ before it, for example SO4^2- or Na^+.' };
  }

  // Electron.
  if (s === 'e') {
    if (charge !== -1) return { ok: false, error: 'An electron is written e^- (charge 1−).' };
    return { ok: true, elements: {}, charge: -1, electron: true };
  }

  const parts = s.split(/[·*•⋅]/);
  const elements = {};
  try {
    parts.forEach((rawPart, index) => {
      const part = rawPart.trim();
      if (part === '') throw new Error('There is a dot with nothing on one side of it.');
      const m = /^(\d+)(.*)$/.exec(part);
      let mult = 1;
      let body = part;
      if (m) {
        if (index === 0) {
          throw new Error('A formula can\'t start with a number. If it is a coefficient, it belongs in the equation, not the formula.');
        }
        if (m[1][0] === '0') throw new Error(`The multiplier ${m[1]} in "${part}" isn't valid.`);
        mult = Number(m[1]);
        body = m[2].trim();
      }
      const counts = parseUnit(body);
      for (const [el, c] of Object.entries(counts)) elements[el] = (elements[el] || 0) + c * mult;
    });
  } catch (err) {
    return { ok: false, error: err.message };
  }
  return { ok: true, elements, charge };
}

/** Molar mass using the provided relative atomic masses. Throws on bad formula or missing mass. */
export function molarMass(text, masses) {
  const p = typeof text === 'string' ? parseFormula(text) : text;
  if (!p || !p.ok) throw new Error(p ? p.error : 'No formula given');
  let total = 0;
  for (const [el, n] of Object.entries(p.elements)) {
    const m = masses[el];
    if (typeof m !== 'number' || !Number.isFinite(m)) throw new Error(`No relative atomic mass given for ${el}`);
    total += m * n;
  }
  // Remove floating point noise (e.g. 3 × 16.0 + 12.0 + 40.1).
  return Math.round(total * 1e9) / 1e9;
}

/** True when both formulas have the same elements, counts and charge. Accepts strings or parse results. */
export function formulasEqual(a, b) {
  const pa = typeof a === 'string' ? parseFormula(a) : a;
  const pb = typeof b === 'string' ? parseFormula(b) : b;
  if (!pa || !pb || !pa.ok || !pb.ok) return false;
  if (pa.charge !== pb.charge) return false;
  const ka = Object.keys(pa.elements);
  const kb = Object.keys(pb.elements);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => pa.elements[k] === pb.elements[k]);
}
