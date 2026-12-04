import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFormula, molarMass, SYMBOLS, formulasEqual } from '../../src/chem/formula.js';

const ok = (text, elements, charge = 0) => {
  const r = parseFormula(text);
  assert.equal(r.ok, true, `${text}: ${r.error}`);
  assert.deepEqual(r.elements, elements, text);
  assert.equal(r.charge, charge, text);
};
const bad = (text, re) => {
  const r = parseFormula(text);
  assert.equal(r.ok, false, `${text} should be rejected`);
  assert.equal(typeof r.error, 'string');
  assert.ok(r.error.length > 10);
  if (re) assert.match(r.error, re, text);
};

test('SYMBOLS has the 118 elements', () => {
  assert.equal(SYMBOLS.size, 118);
  for (const s of ['H', 'He', 'Co', 'Og', 'Ts', 'W', 'U']) assert.ok(SYMBOLS.has(s));
  assert.ok(!SYMBOLS.has('CO'));
});

test('simple formulas', () => {
  ok('H2O', { H: 2, O: 1 });
  ok('NaCl', { Na: 1, Cl: 1 });
  ok('C6H12O6', { C: 6, H: 12, O: 6 });
  ok('C2H5OH', { C: 2, H: 6, O: 1 });
  ok('O2', { O: 2 });
  ok('Fe', { Fe: 1 });
  ok('  H2O  ', { H: 2, O: 1 });
});

test('case sensitivity: Co vs CO', () => {
  ok('Co', { Co: 1 });
  ok('CO', { C: 1, O: 1 });
  ok('CO2', { C: 1, O: 2 });
  ok('CoCl2', { Co: 1, Cl: 2 });
  bad('co', /capital/);
  bad('h2o', /capital/);
  bad('Xx', /isn't an element/);
  bad('Q', /isn't an element/);
  bad('J2', /isn't an element/);
});

test('parentheses and brackets, nested', () => {
  ok('Ca(OH)2', { Ca: 1, O: 2, H: 2 });
  ok('(NH4)2SO4', { N: 2, H: 8, S: 1, O: 4 });
  ok('Al2(SO4)3', { Al: 2, S: 3, O: 12 });
  ok('K4[Fe(CN)6]', { K: 4, Fe: 1, C: 6, N: 6 });
  ok('Mg3(PO4)2', { Mg: 3, P: 2, O: 8 });
  ok('[Cu(NH3)4]^2+', { Cu: 1, N: 4, H: 12 }, 2);
  ok('Ca((OH)2)2', { Ca: 1, O: 4, H: 4 });
  bad('Ca(OH', /not closed/);
  bad('CaOH)2', /without a matching/);
  bad('Ca(OH]2', /don't match/);
  bad('Ca()2', /empty/);
  bad('((((((((((H))))))))))', /Too many/);
});

test('hydrates with · or *', () => {
  ok('CuSO4·5H2O', { Cu: 1, S: 1, O: 9, H: 10 });
  ok('CuSO4*5H2O', { Cu: 1, S: 1, O: 9, H: 10 });
  ok('CaSO4·½H2O'.replace('½', ''), { Ca: 1, S: 1, O: 5, H: 2 });
  ok('Na2CO3·10H2O', { Na: 2, C: 1, O: 13, H: 20 });
  bad('CuSO4·', /nothing/);
  bad('5H2O', /start with a number/);
});

test('charges', () => {
  ok('SO4^2-', { S: 1, O: 4 }, -2);
  ok('Fe^3+', { Fe: 1 }, 3);
  ok('Na^+', { Na: 1 }, 1);
  ok('Cl^-', { Cl: 1 }, -1);
  ok('NH4^+', { N: 1, H: 4 }, 1);
  ok('PO4^{3-}', { P: 1, O: 4 }, -3);
  ok('SO4^2−', { S: 1, O: 4 }, -2); // U+2212 minus
  bad('SO4^-2', /number before the sign/);
  bad('SO42-', /put \^ before it/);
  bad('Na+', /\^/);
  bad('Fe^', /Nothing follows/);
  bad('Fe^0+', /charge of 0/);
  bad('Fe^x', /recognise/);
});

test('electron', () => {
  const r = parseFormula('e^-');
  assert.deepEqual(r, { ok: true, elements: {}, charge: -1, electron: true });
  bad('e');
  bad('e^+');
});

test('other errors are helpful', () => {
  bad('', /Type a formula/);
  bad('H0', /0/);
  bad('H 2O', /spaces/);
  bad('H2O!', /can't be used/);
  bad('Hx', /isn't an element symbol/);
  assert.equal(parseFormula(42).ok, false);
});

test('molarMass', () => {
  const m = { H: 1.0, C: 12.0, O: 16.0, Ca: 40.1, Cu: 63.5, S: 32.1 };
  assert.equal(molarMass('H2O', m), 18);
  assert.equal(molarMass('CaCO3', m), 100.1);
  assert.equal(molarMass('Ca(OH)2', m), 74.1);
  assert.equal(molarMass('CuSO4·5H2O', m), 249.6);
  assert.throws(() => molarMass('NaCl', m), /Na/);
  assert.throws(() => molarMass('co', m));
});

test('formulasEqual', () => {
  assert.ok(formulasEqual('C2H5OH', 'C2H6O'));
  assert.ok(formulasEqual('SO4^2-', 'O4S^2-'));
  assert.ok(!formulasEqual('SO4^2-', 'SO4'));
  assert.ok(!formulasEqual('CO', 'Co'));
  assert.ok(!formulasEqual('H2O', 'H2O2'));
  assert.ok(!formulasEqual('bad', 'bad'));
});
