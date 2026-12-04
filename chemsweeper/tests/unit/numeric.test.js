import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNumber, countSigFigs, checkNumeric, formatNumber } from '../../src/chem/numeric.js';

const val = (text, value, sf) => {
  const r = parseNumber(text);
  assert.equal(r.ok, true, `${text}: ${r.error}`);
  assert.ok(Math.abs(r.value - value) <= Math.abs(value) * 1e-12, `${text} -> ${r.value}`);
  if (sf !== undefined) assert.equal(r.sigFigs, sf, `${text} sig figs`);
};
const rej = (text, re) => {
  const r = parseNumber(text);
  assert.equal(r.ok, false, `${text} should be rejected`);
  if (re) assert.match(r.error, re, `${text}: ${r.error}`);
};

test('plain decimals', () => {
  val('1.00', 1, 3);
  val('-3', -3, 1);
  val('.5', 0.5, 1);
  val('+2.5', 2.5, 2);
  val('0.00120', 0.0012, 3);
  val('100.', 100, 3);
  val(' 42 ', 42, 2);
  val('−4.5', -4.5, 2); // U+2212
});

test('scientific notation forms', () => {
  val('6.02e23', 6.02e23, 3);
  val('6.02E23', 6.02e23, 3);
  val('6.02e-3', 6.02e-3, 3);
  val('6.02 x 10^23', 6.02e23, 3);
  val('6.02 X 10^23', 6.02e23, 3);
  val('6.02×10^23', 6.02e23, 3);
  val('6.02*10^23', 6.02e23, 3);
  val('6.02 × 10^-3', 6.02e-3, 3);
  val('6.02 × 10^−3', 6.02e-3, 3);
  val('6.02 × 10^{-3}', 6.02e-3, 3);
  val('1.20 × 10^3', 1200, 3);
  val('-1.5e2', -150, 2);
});

test('thousands separators: regular and thin spaces', () => {
  val('1 000', 1000, 1);
  val('1 000', 1000);
  val('1 000 000', 1e6);
  val('12 345.6', 12345.6, 6);
  rej('10 00', /space/);
  rej('1 0', /space/);
});

test('commas are rejected with a helpful message', () => {
  rej('1,5', /1\.5/);
  rej('1,000', /comma/);
  rej('1,2,3', /comma/);
});

test('junk is rejected', () => {
  rej('', /Type a number/);
  rej('abc');
  rej('1.2.3');
  rej('--3');
  rej('10^23', /number in front/);
  rej('× 10^3', /number before/);
  rej('2.5 mol', /unit/);
  rej('e5');
  rej('1e');
  rej('NaN');
  rej('Infinity');
  rej('0x10');
  rej(null);
  rej('1'.repeat(80), /too long/);
});

test('countSigFigs', () => {
  const cases = { '1.00': 3, '0.0025': 2, '0.00250': 3, '1200': 2, '1200.': 4, '1.200e3': 4, '6.022 × 10^23': 4,
    '7': 1, '305': 3, '0.5': 1, '0': 1, '50.0': 3, '1 000': 1 };
  for (const [t, n] of Object.entries(cases)) assert.equal(countSigFigs(t), n, t);
  assert.equal(countSigFigs('junk'), null);
});

test('checkNumeric: tolerance', () => {
  const rel = { answer: 0.25, tolerance: { rel: 0.01 } };
  assert.equal(checkNumeric('0.25', rel).closeness, 'exact');
  assert.equal(checkNumeric('0.250', rel).correct, true);
  const w = checkNumeric('0.2497', rel);
  assert.equal(w.correct, true);
  assert.equal(w.closeness, 'within');
  assert.equal(checkNumeric('0.26', rel).correct, false);
  assert.equal(checkNumeric('0.26', rel).closeness, 'off');

  const abs = { answer: 100.1, tolerance: { abs: 0.05 } };
  assert.equal(checkNumeric('100.1', abs).correct, true);
  assert.equal(checkNumeric('100.12', abs).correct, true);
  assert.equal(checkNumeric('100', abs).correct, false);

  assert.equal(checkNumeric('6.02 × 10^23', { answer: 6.022e23, tolerance: { rel: 0.01 } }).correct, true);
  assert.equal(checkNumeric('0', { answer: 0, tolerance: { rel: 0.01 } }).correct, true);
  assert.equal(checkNumeric('7', { answer: 7, tolerance: { abs: 0 } }).correct, true);
  assert.equal(checkNumeric('8', { answer: 7, tolerance: { abs: 0 } }).correct, false);
});

test('checkNumeric: parse errors and hints', () => {
  const e = checkNumeric('1,5', { answer: 1.5, tolerance: { rel: 0.01 } });
  assert.equal(e.correct, false);
  assert.match(e.error, /1\.5/);
  assert.equal(e.value, null);
  assert.match(checkNumeric('2.5', { answer: 0.25, tolerance: { rel: 0.01 } }).hint, /power of ten/);
  assert.match(checkNumeric('-0.25', { answer: 0.25, tolerance: { rel: 0.01 } }).hint, /sign/);
  assert.equal(checkNumeric('0.3', { answer: 0.25, tolerance: { rel: 0.01 } }).hint, undefined);
});

test('checkNumeric: significant figures advise vs require', () => {
  const advise = { answer: 0.25, tolerance: { rel: 0.01 }, sigFigs: { n: 3, mode: 'advise' } };
  const a = checkNumeric('0.25', advise);
  assert.equal(a.correct, true);
  assert.match(a.sigFigNote, /2 significant figures.*3 significant figures.*0\.250/);
  assert.equal(checkNumeric('0.250', advise).sigFigNote, undefined);

  const require = { ...advise, sigFigs: { n: 3, mode: 'require' } };
  assert.equal(checkNumeric('0.25', require).correct, false);
  assert.equal(checkNumeric('0.250', require).correct, true);
  // '1200' could be 2, 3 or 4 s.f.: accept when 3 is required
  assert.equal(checkNumeric('1200', { answer: 1200, tolerance: { rel: 0.01 }, sigFigs: { n: 3, mode: 'require' } }).correct, true);
  assert.equal(checkNumeric('1.20e3', { answer: 1200, tolerance: { rel: 0.01 }, sigFigs: { n: 3, mode: 'require' } }).correct, true);
});

test('formatNumber', () => {
  assert.equal(formatNumber(0.25, 3), '0.250');
  assert.equal(formatNumber(16.665, 3), '16.7');
  assert.equal(formatNumber(1.2044e24, 3), '1.20 × 10^{24}');
  assert.equal(formatNumber(0.0000123, 2), '1.2 × 10^{-5}');
  assert.equal(formatNumber(1200, 2), '1.2 × 10^{3}');
  assert.equal(formatNumber(18, undefined), '18');
  assert.equal(formatNumber(0, 3), '0.00');
});
