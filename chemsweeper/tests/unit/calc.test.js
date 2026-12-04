import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluate } from '../../src/chem/calc.js';

const is = (expr, value) => {
  const r = evaluate(expr);
  assert.equal(r.ok, true, `${expr}: ${r.error}`);
  assert.ok(Math.abs(r.value - value) <= 1e-12 * Math.max(1, Math.abs(value)), `${expr} = ${r.value}, expected ${value}`);
};
const err = (expr, re) => {
  const r = evaluate(expr);
  assert.equal(r.ok, false, `${expr} should fail`);
  if (re) assert.match(r.error, re, `${expr}: ${r.error}`);
};

test('arithmetic and precedence', () => {
  is('1 + 2 * 3', 7);
  is('(1 + 2) * 3', 9);
  is('10 / 4', 2.5);
  is('10 - 4 - 3', 3);
  is('100 / 10 / 2', 5);
  is('2 ^ 3 ^ 2', 512); // right-assoc
  is('2^10', 1024);
});

test('unary minus', () => {
  is('-3 + 5', 2);
  is('-2^2', -4);
  is('2^-1', 0.5);
  is('2 * -3', -6);
  is('-(2 + 3)', -5);
  is('--4', 4);
  is('+4', 4);
  is('3 − 1', 2); // U+2212
});

test('e-notation and multiply signs', () => {
  is('6.022e23 * 2', 1.2044e24);
  is('6.022E23', 6.022e23);
  is('1.5e-3 * 1000', 1.5);
  is('6.02 × 10^23', 6.02e23);
  is('6.02 x 10^23', 6.02e23);
  is('2x3', 6);
  is('3 · 4', 12);
  is('8 ÷ 2', 4);
  is('.5 * 4', 2);
});

test('functions and constants', () => {
  is('log(1000)', 3);
  is('ln(1)', 0);
  is('sqrt(16)', 4);
  is('pi', Math.PI);
  is('2pi', 2 * Math.PI);
  is('2(3 + 1)', 8);
  is('-log(0.001)', 3);
  is('sqrt(9) + log(100)', 5);
  is('LOG(10)', 1);
  is('π * 2', 2 * Math.PI);
  is('14.6 / (23.0 + 35.5)', 14.6 / 58.5);
});

test('errors', () => {
  err('1 / 0', /divide by zero/);
  err('1 / (2 - 2)', /divide by zero/);
  err('', /Type/);
  err('2 +', /ends too soon/);
  err('* 3', /needs a number/);
  err('(2 + 3', /not closed/);
  err('2 + 3)', /without an opening/);
  err('()', /empty/);
  err('alert(1)', /isn't something/);
  err('2 $ 3', /doesn't understand/);
  err('x2', /times/);
  err('sqrt 4', /brackets/);
  err('2 3', /next to each other/);
  err('log(0)', /greater than 0/);
  err('sqrt(-1)', /negative/);
  err('10^400', /too large/);
  err('1+'.repeat(101) + '1', /too long/);
  err('('.repeat(25) + '1' + ')'.repeat(25), /Too many brackets/);
  err('constructor', /isn't something/);
});

test('never uses eval or Function', () => {
  const src = readFileSync(new URL('../../src/chem/calc.js', import.meta.url), 'utf8');
  assert.ok(!/\beval\s*\(/.test(src));
  assert.ok(!/new\s+Function/.test(src));
});
