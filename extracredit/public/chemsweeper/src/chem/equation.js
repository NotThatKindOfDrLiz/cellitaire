// Chemical equation parsing, balance checking and exact balancing. Pure module.

import { parseFormula } from './formula.js';

// One alternation so that '<=>' is matched whole (never as '=').
const ARROW_RE = /<=>|<->|⇌|⇄|↔|->|→|⟶|=/g;
const REVERSIBLE = new Set(['<=>', '<->', '⇌', '⇄', '↔']);
const STATE_RE = /\((s|l|g|aq)\)$/i;
const MAX_LENGTH = 300;

/** Split one side of an equation on '+' separators, ignoring '+' that belong to a charge (after ^). */
function splitSide(side) {
  const terms = [];
  let cur = '';
  for (const ch of side) {
    if (ch === '+' && !/\^\{?\d*$/.test(cur)) {
      terms.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  terms.push(cur);
  return terms.map((t) => t.trim());
}

function parseTerm(term, sideName) {
  if (term === '') return { ok: false, error: `There is a "+" with nothing next to it on the ${sideName} side.` };
  let t = term;
  let state = null;
  const sm = STATE_RE.exec(t);
  if (sm) {
    state = sm[1].toLowerCase();
    t = t.slice(0, sm.index).trim();
  }
  let coefficient = null;
  const cm = /^(\d+)\s*(.*)$/.exec(t);
  if (cm) {
    if (/^\d+\s*\//.test(t)) return { ok: false, error: 'Use whole-number coefficients, not fractions.' };
    coefficient = Number(cm[1]);
    if (coefficient === 0) return { ok: false, error: `A coefficient of 0 in "${term}" would remove that substance.` };
    t = cm[2].trim();
  } else if (/^\d*\.\d+/.test(t) || /^\d+\/\d+/.test(t)) {
    return { ok: false, error: 'Use whole-number coefficients, not decimals or fractions.' };
  }
  if (t === '') return { ok: false, error: `"${term}" has a number but no formula.` };
  const parsed = parseFormula(t);
  if (!parsed.ok) return { ok: false, error: `In "${term}": ${parsed.error}` };
  return { ok: true, species: { formula: t, coefficient, state, elements: parsed.elements, charge: parsed.charge } };
}

/**
 * parseEquation('2H2(g) + O2(g) -> 2H2O(l)')
 * -> { ok: true, reactants: [{ formula, coefficient|null, state|null, elements, charge }], products: [...], reversible }
 */
export function parseEquation(text) {
  if (typeof text !== 'string' || text.trim() === '') return { ok: false, error: 'Type an equation.' };
  if (text.length > MAX_LENGTH) return { ok: false, error: 'That equation is too long.' };
  const s = text.replace(/[−–—]/g, '-');

  const matches = [...s.matchAll(ARROW_RE)];
  if (matches.length > 1) return { ok: false, error: 'An equation needs exactly one arrow.' };
  const found = matches.length === 1
    ? { index: matches[0].index, length: matches[0][0].length, reversible: REVERSIBLE.has(matches[0][0]) }
    : null;
  if (!found) return { ok: false, error: 'An equation needs an arrow (->) between the reactants and the products.' };

  const left = s.slice(0, found.index);
  const right = s.slice(found.index + found.length);
  if (left.trim() === '') return { ok: false, error: 'There are no reactants before the arrow.' };
  if (right.trim() === '') return { ok: false, error: 'There are no products after the arrow.' };

  const out = { ok: true, reactants: [], products: [], reversible: found.reversible };
  for (const [name, sideText, list] of [['left', left, out.reactants], ['right', right, out.products]]) {
    for (const term of splitSide(sideText)) {
      const r = parseTerm(term, name);
      if (!r.ok) return r;
      list.push(r.species);
    }
  }
  return out;
}

function gcd(a, b) {
  a = Math.abs(a); b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

function atomWord(n) {
  return n === 1 ? 'atom' : 'atoms';
}

function chargeText(q) {
  if (q === 0) return '0';
  const size = Math.abs(q);
  return `${size === 1 ? '1' : size}${q > 0 ? '+' : '−'}`;
}

function asEquation(eq) {
  if (typeof eq === 'string') {
    const p = parseEquation(eq);
    if (!p.ok) throw new Error(p.error);
    return p;
  }
  return eq;
}

/**
 * checkBalance(eq, coefficients)
 * coefficients: integers for reactants then products. If omitted, the coefficients written in the equation are used (missing = 1).
 * -> { balanced, lowestTerms, atoms: { El: { left, right } }, charge: { left, right }, problems: string[] }
 */
export function checkBalance(eqInput, coefficients) {
  const eq = asEquation(eqInput);
  const species = [...eq.reactants, ...eq.products];
  const nLeft = eq.reactants.length;
  const coefs = coefficients ?? species.map((sp) => sp.coefficient ?? 1);
  const problems = [];

  const result = { balanced: false, lowestTerms: false, atoms: {}, charge: { left: 0, right: 0 }, problems };
  if (!Array.isArray(coefs) || coefs.length !== species.length) {
    problems.push(`This equation needs ${species.length} coefficients, one for each substance.`);
    return result;
  }
  let valid = true;
  coefs.forEach((c, i) => {
    const f = species[i].formula;
    if (typeof c !== 'number' || !Number.isInteger(c)) {
      problems.push(`The coefficient for ${f} must be a whole number.`);
      valid = false;
    } else if (c === 0) {
      problems.push(`The coefficient for ${f} is 0, which would remove it from the equation. Every substance needs at least 1.`);
      valid = false;
    } else if (c < 0) {
      problems.push(`The coefficient for ${f} is negative. Coefficients count particles, so they must be positive.`);
      valid = false;
    }
  });

  // Atom and charge totals (computed even for invalid coefficients so the table can be shown).
  const order = [];
  species.forEach((sp, i) => {
    const side = i < nLeft ? 'left' : 'right';
    const c = Number.isFinite(coefs[i]) ? coefs[i] : 0;
    for (const [el, n] of Object.entries(sp.elements)) {
      if (!result.atoms[el]) { result.atoms[el] = { left: 0, right: 0 }; order.push(el); }
      result.atoms[el][side] += c * n;
    }
    result.charge[side] += c * sp.charge;
  });

  let atomsOk = true;
  for (const el of order) {
    const { left, right } = result.atoms[el];
    if (left !== right) {
      atomsOk = false;
      if (valid) problems.push(`Left side has ${left} ${el} ${atomWord(left)} but the right side has ${right}.`);
    }
  }
  const chargeOk = result.charge.left === result.charge.right;
  if (!chargeOk && valid) {
    problems.push(`The total charge on the left is ${chargeText(result.charge.left)} but on the right it is ${chargeText(result.charge.right)}. Charge must balance too.`);
  }
  result.balanced = valid && atomsOk && chargeOk;
  if (valid) result.lowestTerms = coefs.reduce((g, c) => gcd(g, c), 0) === 1;
  return result;
}

// ---- exact rational arithmetic (BigInt) for balance() ----

function bgcd(a, b) {
  if (a < 0n) a = -a;
  if (b < 0n) b = -b;
  while (b) [a, b] = [b, a % b];
  return a;
}
function frac(n, d = 1n) {
  if (d === 0n) throw new Error('division by zero');
  if (d < 0n) { n = -n; d = -d; }
  const g = bgcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}
const fsub = (a, b) => frac(a.n * b.d - b.n * a.d, a.d * b.d);
const fmul = (a, b) => frac(a.n * b.n, a.d * b.d);
const fdiv = (a, b) => frac(a.n * b.d, a.d * b.n);

/**
 * balance(eq) -> smallest positive whole-number coefficients [reactants..., products...],
 * or null when the equation cannot be balanced or has more than one independent way to balance.
 */
export function balance(eqInput) {
  let eq;
  try { eq = asEquation(eqInput); } catch { return null; }
  const species = [...eq.reactants, ...eq.products];
  const nLeft = eq.reactants.length;
  const cols = species.length;
  const elements = [...new Set(species.flatMap((sp) => Object.keys(sp.elements)))];

  const rows = elements.map((el) => species.map((sp, j) => {
    const v = BigInt(sp.elements[el] || 0);
    return frac(j < nLeft ? v : -v);
  }));
  if (species.some((sp) => sp.charge !== 0)) {
    rows.push(species.map((sp, j) => frac(BigInt(j < nLeft ? sp.charge : -sp.charge))));
  }

  // Reduced row echelon form.
  const pivotCols = [];
  let r = 0;
  for (let c = 0; c < cols && r < rows.length; c++) {
    let p = r;
    while (p < rows.length && rows[p][c].n === 0n) p++;
    if (p === rows.length) continue;
    [rows[r], rows[p]] = [rows[p], rows[r]];
    const pv = rows[r][c];
    rows[r] = rows[r].map((x) => fdiv(x, pv));
    for (let k = 0; k < rows.length; k++) {
      if (k !== r && rows[k][c].n !== 0n) {
        const f = rows[k][c];
        rows[k] = rows[k].map((x, j) => fsub(x, fmul(f, rows[r][j])));
      }
    }
    pivotCols.push(c);
    r++;
  }
  const free = [];
  for (let c = 0; c < cols; c++) if (!pivotCols.includes(c)) free.push(c);
  if (free.length !== 1) return null; // 0: only the trivial solution; >1: ambiguous

  const f = free[0];
  const vec = new Array(cols).fill(null);
  vec[f] = frac(1n);
  pivotCols.forEach((c, i) => { vec[c] = frac(-rows[i][f].n, rows[i][f].d); });

  let lcm = 1n;
  for (const v of vec) lcm = (lcm * v.d) / bgcd(lcm, v.d);
  let ints = vec.map((v) => (v.n * lcm) / v.d);
  const g = ints.reduce((a, b) => bgcd(a, b), 0n);
  ints = ints.map((x) => x / g);
  if (ints[0] < 0n) ints = ints.map((x) => -x);
  if (ints.some((x) => x <= 0n)) return null;
  return ints.map(Number);
}
