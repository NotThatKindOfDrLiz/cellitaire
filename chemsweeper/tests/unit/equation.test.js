import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEquation, checkBalance, balance } from '../../src/chem/equation.js';

test('parseEquation: arrows, states, coefficients', () => {
  const r = parseEquation('2H2(g) + O2(g) -> 2H2O(l)');
  assert.equal(r.ok, true);
  assert.equal(r.reversible, false);
  assert.deepEqual(r.reactants.map((s) => [s.formula, s.coefficient, s.state]), [['H2', 2, 'g'], ['O2', null, 'g']]);
  assert.deepEqual(r.products.map((s) => [s.formula, s.coefficient, s.state]), [['H2O', 2, 'l']]);

  for (const arrow of ['->', '→', '=', '⟶']) {
    const e = parseEquation(`Fe + O2 ${arrow} Fe2O3`);
    assert.equal(e.ok, true, arrow);
    assert.equal(e.reversible, false);
  }
  for (const arrow of ['<=>', '⇌']) {
    const e = parseEquation(`N2 + 3H2 ${arrow} 2NH3`);
    assert.equal(e.ok, true, arrow);
    assert.equal(e.reversible, true);
    assert.equal(e.products.length, 1);
  }
  const aq = parseEquation('NaCl(aq) + AgNO3(aq) -> AgCl(s) + NaNO3(aq)');
  assert.deepEqual(aq.reactants.map((s) => s.state), ['aq', 'aq']);
  assert.equal(aq.products[0].state, 's');
});

test('parseEquation: charges containing + are not split', () => {
  const r = parseEquation('Cu + 2Ag^+ -> Cu^2+ + 2Ag');
  assert.equal(r.ok, true);
  assert.deepEqual(r.reactants.map((s) => [s.formula, s.charge]), [['Cu', 0], ['Ag^+', 1]]);
  assert.deepEqual(r.products.map((s) => [s.formula, s.charge]), [['Cu^2+', 2], ['Ag', 0]]);
  const half = parseEquation('Fe^3+ + e^- -> Fe^2+');
  assert.equal(half.reactants.length, 2);
  assert.equal(half.reactants[1].charge, -1);
});

test('parseEquation: errors', () => {
  assert.match(parseEquation('H2 + O2').error, /arrow/);
  assert.match(parseEquation('H2 -> O2 -> H2O').error, /one arrow/);
  assert.match(parseEquation(' -> H2O').error, /reactants/);
  assert.match(parseEquation('H2 + -> H2O').error, /nothing/);
  assert.match(parseEquation('h2 + O2 -> H2O').error, /capital/);
  assert.match(parseEquation('1/2O2 + H2 -> H2O').error, /fraction/i);
  assert.match(parseEquation('0H2 -> H2').error, /0/);
  assert.equal(parseEquation('').ok, false);
});

test('checkBalance: balanced and lowest terms', () => {
  const r = checkBalance('Fe + O2 -> Fe2O3', [4, 3, 2]);
  assert.equal(r.balanced, true);
  assert.equal(r.lowestTerms, true);
  assert.deepEqual(r.atoms, { Fe: { left: 4, right: 4 }, O: { left: 6, right: 6 } });
  assert.deepEqual(r.problems, []);

  const m = checkBalance('Fe + O2 -> Fe2O3', [8, 6, 4]);
  assert.equal(m.balanced, true);
  assert.equal(m.lowestTerms, false);
});

test('checkBalance: plain-English problems', () => {
  const r = checkBalance('H2 + O2 -> H2O', [1, 1, 1]);
  assert.equal(r.balanced, false);
  assert.ok(r.problems.includes('Left side has 2 O atoms but the right side has 1.'), r.problems.join('|'));
  const r2 = checkBalance('Fe + O2 -> Fe2O3', [2, 1, 1]);
  assert.ok(r2.problems.includes('Left side has 2 O atoms but the right side has 3.'));
  const r3 = checkBalance('Na + Cl2 -> NaCl', [1, 1, 1]);
  assert.ok(r3.problems.includes('Left side has 1 Na atom but the right side has 1.') === false);
  assert.ok(r3.problems.includes('Left side has 2 Cl atoms but the right side has 1.'));
});

test('checkBalance: uses written coefficients when none are passed', () => {
  assert.equal(checkBalance('2H2 + O2 -> 2H2O').balanced, true);
  assert.equal(checkBalance('H2 + O2 -> H2O').balanced, false);
});

test('checkBalance: charge conservation', () => {
  const bad = checkBalance('Cu + Ag^+ -> Cu^2+ + Ag', [1, 1, 1, 1]);
  assert.equal(bad.balanced, false);
  assert.deepEqual(bad.charge, { left: 1, right: 2 });
  assert.ok(bad.problems.some((p) => /charge/.test(p)));
  // atoms balance but charge doesn't
  assert.ok(!bad.problems.some((p) => /atom/.test(p)));
  const good = checkBalance('Cu + Ag^+ -> Cu^2+ + Ag', [1, 2, 1, 2]);
  assert.equal(good.balanced, true);
  assert.equal(checkBalance('Fe^3+ + e^- -> Fe^2+', [1, 1, 1]).balanced, true);
  assert.equal(checkBalance('Cl2 + e^- -> Cl^-', [1, 2, 2]).balanced, true);
  assert.equal(checkBalance('Cl2 + e^- -> Cl^-', [1, 1, 2]).balanced, false);
});

test('checkBalance: invalid coefficients', () => {
  const z = checkBalance('H2 + O2 -> H2O', [0, 0, 0]);
  assert.equal(z.balanced, false);
  assert.ok(z.problems.some((p) => /is 0/.test(p)));
  const n = checkBalance('H2 + O2 -> H2O', [-2, -1, -2]);
  assert.equal(n.balanced, false);
  assert.ok(n.problems.some((p) => /negative/.test(p)));
  assert.equal(checkBalance('H2 + O2 -> H2O', [2, 0.5 * 2, 2.5]).balanced, false);
  assert.match(checkBalance('H2 + O2 -> H2O', [2, 1]).problems[0], /3 coefficients/);
});

const CASES = [
  ['C3H8 + O2 -> CO2 + H2O', [1, 5, 3, 4]],
  ['C2H5OH + O2 -> CO2 + H2O', [1, 3, 2, 3]],
  ['C6H12O6 + O2 -> CO2 + H2O', [1, 6, 6, 6]],
  ['CH4 + O2 -> CO2 + H2O', [1, 2, 1, 2]],
  ['C8H18 + O2 -> CO2 + H2O', [2, 25, 16, 18]],
  ['Fe + O2 -> Fe2O3', [4, 3, 2]],
  ['Al + O2 -> Al2O3', [4, 3, 2]],
  ['Mg + O2 -> MgO', [2, 1, 2]],
  ['Na + H2O -> NaOH + H2', [2, 2, 2, 1]],
  ['CaCO3 -> CaO + CO2', [1, 1, 1]],
  ['N2 + H2 <=> NH3', [1, 3, 2]],
  ['Al + HCl -> AlCl3 + H2', [2, 6, 2, 3]],
  ['Fe2O3 + CO -> Fe + CO2', [1, 3, 2, 3]],
  ['Ca(OH)2 + HNO3 -> Ca(NO3)2 + H2O', [1, 2, 1, 2]],
  ['(NH4)2SO4 + NaOH -> Na2SO4 + NH3 + H2O', [1, 2, 1, 2, 2]],
  ['CuSO4·5H2O -> CuSO4 + H2O', [1, 1, 5]],
  ['KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2', [2, 16, 2, 2, 8, 5]],
  ['Cu + Ag^+ -> Cu^2+ + Ag', [1, 2, 1, 2]],
  ['Fe^3+ + e^- -> Fe^2+', [1, 1, 1]],
  ['Cu^2+ + e^- -> Cu', [1, 2, 1]],
  ['MnO4^- + H^+ + e^- -> Mn^2+ + H2O', [1, 8, 5, 1, 4]],
  ['Cr2O7^2- + H^+ + e^- -> Cr^3+ + H2O', [1, 14, 6, 2, 7]],
  ['Zn + Cu^2+ -> Zn^2+ + Cu', [1, 1, 1, 1]],
  ['Ba^2+ + SO4^2- -> BaSO4', [1, 1, 1]],
  ['Pb^2+ + I^- -> PbI2', [1, 2, 1]],
];

test('balance(): real equations, smallest whole numbers', () => {
  for (const [eq, want] of CASES) {
    assert.deepEqual(balance(eq), want, eq);
    const check = checkBalance(eq, want);
    assert.equal(check.balanced, true, eq);
    assert.equal(check.lowestTerms, true, eq);
  }
});

test('balance(): adversarial inputs', () => {
  // changed subscripts can't be balanced
  assert.equal(balance('H2O -> H2O2'), null);
  assert.equal(balance('Fe + O2 -> Fe2O3 + Fe3O4'), null); // two independent ways: ambiguous
  assert.equal(balance('H2 + O2 -> H2O + H2O2'), null); // ambiguous
  assert.equal(balance('Na -> Cl'), null); // impossible
  assert.equal(balance('Cu -> Cu^2+'), null); // charge cannot balance without electrons
  assert.equal(balance('not an equation'), null);
  // the multiple 8,6,4 balances but is not lowest terms
  const m = checkBalance('Fe + O2 -> Fe2O3', [8, 6, 4]);
  assert.equal(m.balanced, true);
  assert.equal(m.lowestTerms, false);
  // a changed subscript the student invented (Fe2O3 -> FeO2) changes the answer
  assert.deepEqual(balance('Fe + O2 -> FeO2'), [1, 1, 1]);
});

test('balance(): accepts a parsed equation', () => {
  const eq = parseEquation('H2 + O2 -> H2O');
  assert.deepEqual(balance(eq), [2, 1, 2]);
});
