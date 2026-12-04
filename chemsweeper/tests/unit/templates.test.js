import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEMPLATES, SCHOOL_AR, AVOGADRO, COMPOUNDS, NUCLIDES } from '../../src/learning/templates.js';
import { createRng } from '../../src/engine/rng.js';
import { parseFormula } from '../../src/chem/formula.js';
import { checkAnswer } from '../../src/learning/check.js';
import { formatNumber } from '../../src/chem/numeric.js';

const refs = JSON.parse(readFileSync(new URL('../../content/references.json', import.meta.url), 'utf8'));
const REF_IDS = new Set(refs.references.map((r) => r.id));
const EXPECTED_AR = { H: 1.0, C: 12.0, N: 14.0, O: 16.0, Na: 23.0, Mg: 24.3, Al: 27.0, S: 32.1, Cl: 35.5, K: 39.1, Ca: 40.1, Fe: 55.8, Cu: 63.5, Zn: 65.4 };
const byId = Object.fromEntries(TEMPLATES.map((t) => [t.id, t]));

function samples(t, count = 60, seed = 1) {
  const rng = createRng(seed);
  return Array.from({ length: count }, () => t.generate(rng));
}

/** Independent Mr: walk the formula with a regex (no parser reuse for the arithmetic). */
function independentMr(formula, ar) {
  const p = parseFormula(formula);
  let total = 0;
  for (const [el, n] of Object.entries(p.elements)) total += ar[el] * n;
  return Math.round(total * 10) / 10;
}
const num = (re, text) => Number(re.exec(text)[1]);

test('school Ar values', () => {
  assert.deepEqual({ ...SCHOOL_AR }, EXPECTED_AR);
  assert.equal(AVOGADRO, 6.022e23);
  for (const c of COMPOUNDS) {
    const p = parseFormula(c.formula);
    assert.ok(p.ok, c.formula);
    for (const el of Object.keys(p.elements)) assert.ok(el in SCHOOL_AR, `${c.formula} uses ${el}`);
  }
  for (const n of NUCLIDES) assert.ok(n.a >= n.z && n.z > 0);
});

test('required templates exist with metadata', () => {
  for (const id of ['tpl-mr', 'tpl-mass-to-moles', 'tpl-moles-to-mass', 'tpl-moles-to-particles', 'tpl-subatomic', 'tpl-concentration', 'tpl-percent-yield']) {
    const t = byId[id];
    assert.ok(t, id);
    for (const k of ['module', 'topic', 'objective']) assert.equal(typeof t[k], 'string');
    assert.ok([1, 2, 3, 4].includes(t.level));
    assert.equal(typeof t.generate, 'function');
  }
});

test('every generated question follows the schema', () => {
  for (const t of TEMPLATES) {
    for (const q of samples(t)) {
      assert.ok(q.id.startsWith(`${t.id}#`), q.id);
      assert.equal(q.type, 'numeric');
      assert.equal(q.review, 'auto-validated');
      assert.equal(q.v, 1);
      assert.equal(q.module, t.module);
      assert.equal(q.objective, t.objective);
      assert.equal(typeof q.prompt, 'string');
      assert.equal(typeof q.explanation, 'string');
      assert.ok(q.explanation.length > 20);
      assert.ok(Number.isFinite(q.answer));
      assert.ok(q.answer > 0);
      assert.ok(q.tolerance && (typeof q.tolerance.rel === 'number' || typeof q.tolerance.abs === 'number'));
      assert.ok(q.units === null || typeof q.units === 'string');
      assert.equal(typeof q.given, 'object');
      assert.ok(Array.isArray(q.sources) && q.sources.length >= 1);
      for (const s of q.sources) assert.ok(REF_IDS.has(s), `unknown source ${s}`);
      if (q.sigFigs) assert.ok(['advise', 'require'].includes(q.sigFigs.mode));
      // The worked answer (in the explanation's style) is accepted by the checker.
      const typed = q.sigFigs ? formatNumber(q.answer, q.sigFigs.n).replace(/\{|\}/g, '') : String(q.answer);
      const res = checkAnswer(q, typed);
      assert.equal(res.correct, true, `${q.id}: ${typed} -> ${res.feedback.join(' ')}`);
      assert.deepEqual(res.feedback, ['Correct.'], q.id);
    }
  }
});

test('determinism: same seed -> same questions; ids identify variants', () => {
  for (const t of TEMPLATES) {
    assert.deepEqual(samples(t, 20, 42), samples(t, 20, 42), t.id);
    const seen = new Map();
    for (const q of samples(t, 80, 7)) {
      if (seen.has(q.id)) assert.deepEqual(q, seen.get(q.id), `id ${q.id} reused for a different question`);
      seen.set(q.id, q);
    }
    assert.ok(seen.size >= 5, `${t.id} has variety`);
  }
});

test('relative formula mass: answers recomputed, Ar values given', () => {
  for (const q of samples(byId['tpl-mr'], 80)) {
    const formula = q.id.split('#')[1];
    const p = parseFormula(formula);
    assert.deepEqual(Object.keys(q.given).sort(), Object.keys(p.elements).sort());
    for (const [el, v] of Object.entries(q.given)) assert.equal(v, EXPECTED_AR[el]);
    assert.equal(q.answer, independentMr(formula, EXPECTED_AR));
    assert.ok(q.prompt.includes(`[[${formula}]]`));
    assert.ok(q.tolerance.abs <= 0.05); // answers are exact to 0.1
    assert.equal(checkAnswer(q, (q.answer + 0.1).toFixed(1)).correct, false);
  }
  // spot checks against hand calculation
  const rng = { int: (n) => COMPOUNDS.findIndex((c) => c.formula === 'CaCO3') % n };
  assert.equal(byId['tpl-mr'].generate(rng).answer, 100.1);
});

test('mass -> moles and moles -> mass: answers recomputed', () => {
  for (const q of samples(byId['tpl-mass-to-moles'], 60)) {
    const formula = /\[\[([^\]]+)\]\]/.exec(q.prompt)[1];
    const mass = num(/are in ([\d.]+) g/, q.prompt);
    const M = independentMr(formula, q.given);
    assert.ok(Math.abs(q.answer - mass / M) < 1e-9, q.id);
    assert.ok(q.answer >= 0.01 && q.answer <= 5, q.id);
    assert.equal(q.units, 'mol');
    // stated mass has at most 3 s.f. of precision, so a 1% tolerance is fair
    assert.ok(q.tolerance.rel >= 0.005 && q.tolerance.rel <= 0.02);
  }
  for (const q of samples(byId['tpl-moles-to-mass'], 60)) {
    const formula = /\[\[([^\]]+)\]\]/.exec(q.prompt)[1];
    const n = num(/mass of ([\d.]+) mol/, q.prompt);
    const M = independentMr(formula, q.given);
    assert.ok(Math.abs(q.answer - n * M) < 1e-9, q.id);
    assert.equal(q.units, 'g');
  }
});

test('moles -> particles uses the given Avogadro constant', () => {
  for (const q of samples(byId['tpl-moles-to-particles'], 40)) {
    assert.equal(q.given['N_{A}'], 6.022e23);
    const n = num(/in ([\d.]+) mol/, q.prompt);
    assert.ok(Math.abs(q.answer / (n * 6.022e23) - 1) < 1e-12);
    assert.ok(['molecules', 'atoms'].includes(q.units));
    assert.equal(checkAnswer(q, `${(q.answer / 1e23).toFixed(2)} × 10^23`).correct, true);
  }
});

test('protons / neutrons / electrons', () => {
  for (const q of samples(byId['tpl-subatomic'], 80)) {
    const m = /\[\[\^\{(\d+)\}_\{(\d+)\}([A-Z][a-z]?)(\^(\d*)([+-]))?\]\]/.exec(q.prompt);
    assert.ok(m, q.prompt);
    const a = Number(m[1]); const z = Number(m[2]);
    const charge = m[4] ? (m[5] ? Number(m[5]) : 1) * (m[6] === '-' ? -1 : 1) : 0;
    const kind = /How many (\w+)/.exec(q.prompt)[1];
    const expected = { protons: z, neutrons: a - z, electrons: z - charge }[kind];
    assert.equal(q.answer, expected, q.id);
    assert.ok(Number.isInteger(q.answer));
    assert.deepEqual(q.tolerance, { abs: 0 });
    assert.equal(q.prompt.includes(' ion?'), charge !== 0);
  }
});

test('concentration: cm^3 converted to dm^3, realistic values', () => {
  for (const q of samples(byId['tpl-concentration'], 60)) {
    const n = num(/^([\d.]+) mol/, q.prompt);
    const v = num(/make ([\d.]+) cm\^\{3\}/, q.prompt);
    assert.ok(Math.abs(q.answer - n / (v / 1000)) < 1e-9, q.id);
    assert.ok(q.answer > 0 && q.answer <= 2.0 + 1e-9, `${q.id} concentration ${q.answer}`);
    assert.equal(q.units, 'mol/dm^{3}');
    // forgetting to convert cm^3 is caught with a power-of-ten hint
    const wrong = checkAnswer(q, String(n / v));
    assert.equal(wrong.correct, false);
    assert.ok(wrong.feedback.some((f) => /power of ten/.test(f)));
  }
});

test('percentage yield', () => {
  for (const q of samples(byId['tpl-percent-yield'], 60)) {
    const expected = num(/make ([\d.]+) g/, q.prompt);
    const actual = num(/collected ([\d.]+) g/, q.prompt);
    assert.ok(actual < expected);
    assert.ok(Math.abs(q.answer - (actual / expected) * 100) < 1e-9);
    assert.ok(q.answer >= 50 && q.answer <= 100);
    assert.equal(q.units, '%');
  }
});

test('templates do not use Math.random or Date', () => {
  const src = readFileSync(new URL('../../src/learning/templates.js', import.meta.url), 'utf8');
  assert.ok(!/Math\.random|Date\.now|new Date/.test(src));
});
