import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAnswer } from '../../src/learning/check.js';

const UNKIND = /\b(wrong!|stupid|obviously|easy|silly|careless|simply|just guess)\b/i;
function assertKind(result) {
  assert.ok(Array.isArray(result.feedback) && result.feedback.length > 0);
  for (const f of result.feedback) {
    assert.equal(typeof f, 'string');
    assert.ok(!UNKIND.test(f), `unkind feedback: ${f}`);
  }
}

const mc = {
  id: 'atom-001', type: 'mc', prompt: 'Which pair are isotopes?',
  choices: [
    { text: '[[^{35}_{17}Cl]] and [[^{37}_{17}Cl]]' },
    { text: '[[^{40}_{18}Ar]] and [[^{40}_{20}Ca]]', why: 'These have different numbers of protons, so they are different elements.' },
    { text: '[[O2]] and [[O3]]' },
  ],
  answer: 0,
};

test('mc', () => {
  const right = checkAnswer(mc, 0);
  assert.equal(right.correct, true);
  assertKind(right);
  const wrong = checkAnswer(mc, 1);
  assert.equal(wrong.correct, false);
  assert.ok(wrong.feedback.includes(mc.choices[1].why));
  assert.ok(wrong.feedback.some((f) => /correct answer is A/.test(f)));
  assertKind(wrong);
  const noWhy = checkAnswer(mc, 2);
  assert.equal(noWhy.feedback.length, 2);
  assert.equal(checkAnswer(mc, 7).detail.invalid, true);
  assert.equal(checkAnswer(mc, null).correct, false);
  assert.equal(checkAnswer(mc, '0').correct, false);
});

const multi = {
  id: 'pt-001', type: 'multi', prompt: 'Which are noble gases?',
  choices: [{ text: 'He' }, { text: 'Ne' }, { text: 'N', why: 'Nitrogen is in group 15.' }, { text: 'Ar' }],
  answer: [0, 1, 3],
};

test('multi: exactly the right set', () => {
  assert.equal(checkAnswer(multi, [3, 0, 1]).correct, true);
  assert.equal(checkAnswer(multi, [0, 1, 1, 3]).correct, true);
  const missed = checkAnswer(multi, [0, 1]);
  assert.equal(missed.correct, false);
  assert.deepEqual(missed.detail.missed, [3]);
  assert.ok(missed.feedback.some((f) => /missed: D/.test(f)));
  const extra = checkAnswer(multi, [0, 1, 2, 3]);
  assert.equal(extra.correct, false);
  assert.deepEqual(extra.detail.extra, [2]);
  assert.ok(extra.feedback.some((f) => /not correct: C/.test(f)));
  assert.ok(extra.feedback.some((f) => f.includes('group 15')));
  assertKind(extra);
  assert.equal(checkAnswer(multi, []).detail.invalid, true);
  assert.equal(checkAnswer(multi, [9]).detail.invalid, true);
  assert.equal(checkAnswer(multi, 0).detail.invalid, true);
});

test('tf', () => {
  const q = { type: 'tf', prompt: 'Isotopes have the same number of protons.', answer: true };
  assert.equal(checkAnswer(q, true).correct, true);
  const w = checkAnswer(q, false);
  assert.equal(w.correct, false);
  assert.match(w.feedback[0], /true/);
  assert.equal(checkAnswer(q, 'true').detail.invalid, true);
});

const numeric = {
  type: 'numeric', prompt: 'Moles in 25.0 g of CaCO3?', answer: 25.0 / 100.1,
  tolerance: { rel: 0.01 }, units: 'mol', sigFigs: { n: 3, mode: 'advise' },
};

test('numeric: correct, tolerance, units, sig figs', () => {
  const r = checkAnswer(numeric, '0.250');
  assert.equal(r.correct, true);
  assert.equal(r.detail.closeness, 'within');
  assert.deepEqual(r.feedback, ['Correct.']);
  const sf = checkAnswer(numeric, '0.25');
  assert.equal(sf.correct, true);
  assert.ok(sf.feedback.some((f) => /significant figures/.test(f)));
  assert.equal(checkAnswer(numeric, '0.250 mol').correct, true); // unit typed anyway: accepted
  assert.equal(checkAnswer(numeric, '2.50e-1').correct, true);
  const off = checkAnswer(numeric, '0.3');
  assert.equal(off.correct, false);
  assert.ok(off.feedback.some((f) => f.includes('0.250 mol')));
  assertKind(off);
  const pow = checkAnswer(numeric, '2.50');
  assert.ok(pow.feedback.some((f) => /power of ten/.test(f)));
  const bad = checkAnswer(numeric, '0,25');
  assert.equal(bad.correct, false);
  assert.equal(bad.detail.invalid, true);
  assert.match(bad.feedback[0], /0\.25/);
  assert.equal(checkAnswer(numeric, '').detail.invalid, true);
  assert.equal(checkAnswer(numeric, '0.25 kg').correct, false);
});

test('numeric: required sig figs and unit markup', () => {
  const q = { ...numeric, sigFigs: { n: 3, mode: 'require' } };
  const r = checkAnswer(q, '0.25');
  assert.equal(r.correct, false);
  assert.match(r.feedback[0], /value is right/);
  const conc = { type: 'numeric', answer: 0.4, tolerance: { rel: 0.01 }, units: 'mol/dm^{3}' };
  assert.equal(checkAnswer(conc, '0.400 mol/dm^3').correct, true);
  assert.equal(checkAnswer(conc, '0.400 mol/dm3').correct, true);
  const pct = { type: 'numeric', answer: 77, tolerance: { rel: 0.01 }, units: '%' };
  assert.equal(checkAnswer(pct, '77%').correct, true);
  assert.ok(checkAnswer(pct, '70').feedback.some((f) => f.includes('77%')));
  const count = { type: 'numeric', answer: 20, tolerance: { abs: 0 }, units: 'neutrons' };
  assert.equal(checkAnswer(count, '20').correct, true);
  assert.ok(checkAnswer(count, '17').feedback.includes('Not quite. The answer is 20 neutrons.'));
});

const bal = { type: 'balance', equation: 'Fe + O2 -> Fe2O3', answer: [4, 3, 2], lowestTerms: true };

test('balance: correct, multiples, problems', () => {
  const r = checkAnswer(bal, [4, 3, 2]);
  assert.equal(r.correct, true);
  assert.deepEqual(r.detail.atoms, { Fe: { left: 4, right: 4 }, O: { left: 6, right: 6 } });
  const m = checkAnswer(bal, [8, 6, 4]);
  assert.equal(m.correct, false);
  assert.equal(m.detail.balanced, true);
  assert.ok(m.feedback.some((f) => /divided by 2.*4, 3, 2/.test(f)));
  assertKind(m);
  const loose = checkAnswer({ ...bal, lowestTerms: false }, [8, 6, 4]);
  assert.equal(loose.correct, true);
  const w = checkAnswer(bal, [2, 1, 1]);
  assert.equal(w.correct, false);
  assert.ok(w.feedback.includes('Left side has 2 O atoms but the right side has 3.'));
  assert.deepEqual(w.detail.atoms.Fe, { left: 2, right: 2 });
  assertKind(w);
  assert.equal(checkAnswer(bal, ['4', '3', '2']).correct, true); // string inputs from text boxes
});

test('balance: zero, negative, wrong length, charge', () => {
  const z = checkAnswer(bal, [4, 0, 2]);
  assert.equal(z.correct, false);
  assert.ok(z.feedback.some((f) => /coefficient of 0 would remove \[\[O2\]\]/.test(f)));
  const n = checkAnswer(bal, [4, -3, 2]);
  assert.ok(n.feedback.some((f) => /can't be negative/.test(f)));
  assert.ok(checkAnswer(bal, [1.5, 3, 2]).feedback.some((f) => /whole numbers/.test(f)));
  assert.equal(checkAnswer(bal, [4, 3]).detail.invalid, true);
  const ion = { type: 'balance', equation: 'Cu + Ag^+ -> Cu^2+ + Ag', lowestTerms: true };
  const ionWrong = checkAnswer(ion, [1, 1, 1, 1]);
  assert.equal(ionWrong.correct, false);
  assert.ok(ionWrong.feedback.some((f) => /charge/.test(f)));
  assert.equal(checkAnswer(ion, [1, 2, 1, 2]).correct, true);
});

test('order', () => {
  const q = { type: 'order', steps: ['Weigh', 'Dissolve', 'Transfer', 'Make up to the mark'] };
  assert.equal(checkAnswer(q, [0, 1, 2, 3]).correct, true);
  const w = checkAnswer(q, [1, 0, 2, 3]);
  assert.equal(w.correct, false);
  assert.deepEqual(w.detail.positionsCorrect, [false, false, true, true]);
  assert.match(w.feedback[0], /2 of 4/);
  assert.match(w.feedback[1], /Step 1 should be: "Weigh"/);
  assert.equal(checkAnswer(q, [0, 0, 1, 2]).detail.invalid, true);
  assert.equal(checkAnswer(q, [0, 1, 2]).detail.invalid, true);
});

test('unknown type', () => {
  assert.equal(checkAnswer({ type: 'essay' }, 'x').correct, false);
  assert.equal(checkAnswer({ type: 'constructor' }, 'x').correct, false);
  assert.equal(checkAnswer(null, 1).correct, false);
});
