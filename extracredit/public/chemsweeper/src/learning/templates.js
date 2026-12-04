// Parameterised numeric question generators. Pure: randomness comes only from the rng passed in
// (anything with int(n), e.g. createRng(seed) from src/engine/rng.js).
//
// Each generate(rng, masses?) returns a question in the content schema (docs/architecture.md §7),
// with id `${templateId}#${variantKey}`. `masses` optionally overrides the school Ar values.

import { molarMass, parseFormula } from '../chem/formula.js';
import { formatNumber } from '../chem/numeric.js';

/** Relative atomic masses as given on school data sheets (1 decimal place). */
export const SCHOOL_AR = Object.freeze({
  H: 1.0, C: 12.0, N: 14.0, O: 16.0, Na: 23.0, Mg: 24.3, Al: 27.0, S: 32.1,
  Cl: 35.5, K: 39.1, Ca: 40.1, Fe: 55.8, Cu: 63.5, Zn: 65.4,
});

export const AVOGADRO = 6.022e23;

/** Curated compounds (every element is in SCHOOL_AR). */
export const COMPOUNDS = Object.freeze([
  { formula: 'H2O', name: 'water' },
  { formula: 'CO2', name: 'carbon dioxide' },
  { formula: 'NH3', name: 'ammonia' },
  { formula: 'CH4', name: 'methane' },
  { formula: 'HCl', name: 'hydrogen chloride' },
  { formula: 'NaCl', name: 'sodium chloride' },
  { formula: 'NaOH', name: 'sodium hydroxide' },
  { formula: 'KCl', name: 'potassium chloride' },
  { formula: 'MgO', name: 'magnesium oxide' },
  { formula: 'CaO', name: 'calcium oxide' },
  { formula: 'CuO', name: 'copper(II) oxide' },
  { formula: 'ZnO', name: 'zinc oxide' },
  { formula: 'MgCl2', name: 'magnesium chloride' },
  { formula: 'CaCl2', name: 'calcium chloride' },
  { formula: 'ZnCl2', name: 'zinc chloride' },
  { formula: 'CaCO3', name: 'calcium carbonate' },
  { formula: 'Na2CO3', name: 'sodium carbonate' },
  { formula: 'H2SO4', name: 'sulfuric acid' },
  { formula: 'HNO3', name: 'nitric acid' },
  { formula: 'KNO3', name: 'potassium nitrate' },
  { formula: 'CuSO4', name: 'copper(II) sulfate' },
  { formula: 'Al2O3', name: 'aluminium oxide' },
  { formula: 'Fe2O3', name: 'iron(III) oxide' },
  { formula: 'Ca(OH)2', name: 'calcium hydroxide' },
  { formula: 'Mg(OH)2', name: 'magnesium hydroxide' },
  { formula: 'Al(OH)3', name: 'aluminium hydroxide' },
  { formula: '(NH4)2SO4', name: 'ammonium sulfate' },
  { formula: 'C2H5OH', name: 'ethanol' },
  { formula: 'C6H12O6', name: 'glucose' },
  { formula: 'CuSO4·5H2O', name: 'hydrated copper(II) sulfate' },
]);

/** Curated nuclides for particle-counting questions. */
export const NUCLIDES = Object.freeze([
  { symbol: 'H', z: 1, a: 1, charge: 0 },
  { symbol: 'H', z: 1, a: 2, charge: 0 },
  { symbol: 'He', z: 2, a: 4, charge: 0 },
  { symbol: 'Li', z: 3, a: 7, charge: 0 },
  { symbol: 'Li', z: 3, a: 7, charge: 1 },
  { symbol: 'C', z: 6, a: 12, charge: 0 },
  { symbol: 'C', z: 6, a: 14, charge: 0 },
  { symbol: 'N', z: 7, a: 14, charge: 0 },
  { symbol: 'O', z: 8, a: 16, charge: 0 },
  { symbol: 'O', z: 8, a: 16, charge: -2 },
  { symbol: 'F', z: 9, a: 19, charge: -1 },
  { symbol: 'Na', z: 11, a: 23, charge: 0 },
  { symbol: 'Na', z: 11, a: 23, charge: 1 },
  { symbol: 'Mg', z: 12, a: 24, charge: 0 },
  { symbol: 'Mg', z: 12, a: 24, charge: 2 },
  { symbol: 'Al', z: 13, a: 27, charge: 3 },
  { symbol: 'S', z: 16, a: 32, charge: -2 },
  { symbol: 'Cl', z: 17, a: 35, charge: 0 },
  { symbol: 'Cl', z: 17, a: 37, charge: 0 },
  { symbol: 'Cl', z: 17, a: 35, charge: -1 },
  { symbol: 'K', z: 19, a: 39, charge: 1 },
  { symbol: 'Ca', z: 20, a: 40, charge: 2 },
  { symbol: 'Fe', z: 26, a: 56, charge: 0 },
  { symbol: 'Fe', z: 26, a: 56, charge: 3 },
  { symbol: 'Cu', z: 29, a: 63, charge: 2 },
  { symbol: 'Zn', z: 30, a: 64, charge: 0 },
]);

const pick = (rng, arr) => arr[rng.int(arr.length)];
/** Strip floating-point noise (0.39999999999999997 -> 0.4). */
const clean = (x) => Number(x.toPrecision(12));

function base(template, variant) {
  return {
    id: `${template.id}#${variant}`,
    v: 1,
    template: template.id,
    module: template.module,
    topic: template.topic,
    objective: template.objective,
    level: template.level,
    type: 'numeric',
    calculator: true,
    periodicTable: 'allowed',
    review: 'auto-validated',
  };
}

function givenFor(formula, masses) {
  const p = parseFormula(formula);
  const given = {};
  for (const el of Object.keys(p.elements)) given[el] = masses[el];
  return given;
}

/** Worked Mr sum, e.g. '40.1 + 12.0 + 3 × 16.0 = 100.1'. */
function mrWorking(formula, masses) {
  const p = parseFormula(formula);
  const terms = Object.entries(p.elements).map(([el, n]) => (n === 1 ? masses[el].toFixed(1) : `${n} × ${masses[el].toFixed(1)}`));
  return `${terms.join(' + ')} = ${mr(formula, masses).toFixed(1)}`;
}

function mr(formula, masses) {
  return Math.round(molarMass(formula, masses) * 10) / 10;
}

function chargeMarkup(q) {
  if (q === 0) return '';
  const size = Math.abs(q);
  return `^${size === 1 ? '' : size}${q > 0 ? '+' : '-'}`;
}

/** Display a decimal to n significant figures as plain text (no exponent for school-sized values). */
const sf = (x, n = 3) => formatNumber(x, n);

const T_MR = {
  id: 'tpl-mr', module: 'moles', topic: 'relative-mass', objective: 'mol.calculate-mr', level: 3,
  generate(rng, masses = SCHOOL_AR) {
    const c = pick(rng, COMPOUNDS);
    const answer = mr(c.formula, masses);
    return {
      ...base(this, c.formula),
      prompt: `Calculate the relative formula mass (M_{r}) of ${c.name}, [[${c.formula}]]. Use the relative atomic masses given and give your answer to one decimal place.`,
      answer,
      tolerance: { abs: 0.05 },
      units: null,
      given: givenFor(c.formula, masses),
      explanation: `Add up the relative atomic masses of every atom in [[${c.formula}]]: ${mrWorking(c.formula, masses)}.`,
      sources: ['openstax-chem2e-ch3'],
    };
  },
};

const MOLE_CHOICES = [0.0500, 0.100, 0.150, 0.200, 0.250, 0.400, 0.500, 0.750, 1.50, 2.00, 2.50, 3.00];

const T_MASS_TO_MOLES = {
  id: 'tpl-mass-to-moles', module: 'moles', topic: 'molar-mass', objective: 'mol.mass-moles', level: 3,
  generate(rng, masses = SCHOOL_AR) {
    const c = pick(rng, COMPOUNDS.filter((x) => !x.formula.includes('·')));
    const n = pick(rng, MOLE_CHOICES);
    const M = mr(c.formula, masses);
    const massText = sf(n * M, 3);
    const mass = Number(massText);
    const answer = clean(mass / M);
    return {
      ...base(this, `${c.formula}-${massText}g`),
      prompt: `How many moles of ${c.name}, [[${c.formula}]], are in ${massText} g? Use the relative atomic masses given.`,
      answer,
      tolerance: { rel: 0.01 },
      units: 'mol',
      sigFigs: { n: 3, mode: 'advise' },
      given: givenFor(c.formula, masses),
      explanation: `M_{r} of [[${c.formula}]] = ${mrWorking(c.formula, masses)}, so the molar mass is ${M.toFixed(1)} g/mol. Moles = mass ÷ molar mass = ${massText} g ÷ ${M.toFixed(1)} g/mol = ${sf(answer)} mol.`,
      sources: ['openstax-chem2e-ch3'],
    };
  },
};

const T_MOLES_TO_MASS = {
  id: 'tpl-moles-to-mass', module: 'moles', topic: 'molar-mass', objective: 'mol.mass-moles', level: 3,
  generate(rng, masses = SCHOOL_AR) {
    const c = pick(rng, COMPOUNDS.filter((x) => !x.formula.includes('·')));
    const n = pick(rng, MOLE_CHOICES);
    const nText = sf(n, 3);
    const M = mr(c.formula, masses);
    const answer = clean(n * M);
    return {
      ...base(this, `${c.formula}-${nText}mol`),
      prompt: `What is the mass of ${nText} mol of ${c.name}, [[${c.formula}]]? Use the relative atomic masses given.`,
      answer,
      tolerance: { rel: 0.01 },
      units: 'g',
      sigFigs: { n: 3, mode: 'advise' },
      given: givenFor(c.formula, masses),
      explanation: `M_{r} of [[${c.formula}]] = ${mrWorking(c.formula, masses)}, so the molar mass is ${M.toFixed(1)} g/mol. Mass = moles × molar mass = ${nText} mol × ${M.toFixed(1)} g/mol = ${sf(answer)} g.`,
      sources: ['openstax-chem2e-ch3'],
    };
  },
};

const PARTICLE_SPECIES = [
  { formula: 'H2O', name: 'water', particle: 'molecules' },
  { formula: 'CO2', name: 'carbon dioxide', particle: 'molecules' },
  { formula: 'CH4', name: 'methane', particle: 'molecules' },
  { formula: 'NH3', name: 'ammonia', particle: 'molecules' },
  { formula: 'O2', name: 'oxygen', particle: 'molecules' },
  { formula: 'Fe', name: 'iron', particle: 'atoms' },
  { formula: 'Cu', name: 'copper', particle: 'atoms' },
  { formula: 'He', name: 'helium', particle: 'atoms' },
  { formula: 'Mg', name: 'magnesium', particle: 'atoms' },
];

const T_MOLES_TO_PARTICLES = {
  id: 'tpl-moles-to-particles', module: 'moles', topic: 'the-mole', objective: 'mol.particles-moles', level: 3,
  generate(rng) {
    const sp = pick(rng, PARTICLE_SPECIES);
    const n = pick(rng, [0.100, 0.200, 0.250, 0.500, 1.50, 2.00, 2.50, 3.00, 4.00, 5.00]);
    const nText = sf(n, 3);
    const answer = clean(n * AVOGADRO);
    return {
      ...base(this, `${sp.formula}-${nText}mol`),
      prompt: `How many ${sp.particle} are in ${nText} mol of ${sp.name}, [[${sp.formula}]]? Use the Avogadro constant given.`,
      answer,
      tolerance: { rel: 0.01 },
      units: sp.particle,
      sigFigs: { n: 3, mode: 'advise' },
      given: { 'N_{A}': AVOGADRO },
      explanation: `Number of ${sp.particle} = moles × Avogadro constant = ${nText} mol × 6.022 × 10^{23} mol^{-1} = ${sf(answer)} ${sp.particle}.`,
      sources: ['openstax-chem2e-ch3', 'nist-codata-avogadro'],
    };
  },
};

const PARTICLE_KINDS = ['protons', 'neutrons', 'electrons'];

const T_SUBATOMIC = {
  id: 'tpl-subatomic', module: 'atomic-structure', topic: 'atomic-mass-number', objective: 'atom.mass-number-neutrons', level: 2,
  generate(rng) {
    const nu = pick(rng, NUCLIDES);
    const kind = pick(rng, PARTICLE_KINDS);
    const charge = chargeMarkup(nu.charge);
    const markup = `[[^{${nu.a}}_{${nu.z}}${nu.symbol}${charge}]]`;
    const isIon = nu.charge !== 0;
    const counts = { protons: nu.z, neutrons: nu.a - nu.z, electrons: nu.z - nu.charge };
    const answer = counts[kind];
    let why;
    if (kind === 'protons') why = `The atomic number (bottom number) is ${nu.z}, so there are ${nu.z} protons.`;
    else if (kind === 'neutrons') why = `Neutrons = mass number − atomic number = ${nu.a} − ${nu.z} = ${answer}.`;
    else if (!isIon) why = `An atom is neutral, so electrons = protons = ${nu.z}.`;
    else if (nu.charge > 0) why = `It has ${nu.z} protons. A ${Math.abs(nu.charge) === 1 ? '1+' : `${nu.charge}+`} charge means it has lost ${nu.charge} electron${nu.charge === 1 ? '' : 's'}: ${nu.z} − ${nu.charge} = ${answer} electrons.`;
    else why = `It has ${nu.z} protons. A ${Math.abs(nu.charge)}− charge means it has gained ${-nu.charge} electron${nu.charge === -1 ? '' : 's'}: ${nu.z} + ${-nu.charge} = ${answer} electrons.`;
    return {
      ...base(this, `${nu.a}${nu.symbol}${charge}-${kind}`),
      prompt: `How many ${kind} are in one ${markup} ${isIon ? 'ion' : 'atom'}?`,
      answer,
      tolerance: { abs: 0 },
      units: kind,
      calculator: false,
      given: {},
      explanation: why,
      sources: ['openstax-chem2e-ch2'],
    };
  },
};

const SOLUTES = [
  { formula: 'NaCl', name: 'sodium chloride' },
  { formula: 'NaOH', name: 'sodium hydroxide' },
  { formula: 'HCl', name: 'hydrochloric acid' },
  { formula: 'CuSO4', name: 'copper(II) sulfate' },
  { formula: 'KNO3', name: 'potassium nitrate' },
  { formula: 'H2SO4', name: 'sulfuric acid' },
];

const T_CONCENTRATION = {
  id: 'tpl-concentration', module: 'moles', topic: 'concentration', objective: 'mol.concentration', level: 3,
  generate(rng) {
    const s = pick(rng, SOLUTES);
    // Pick a realistic concentration (≤ 2 mol/dm^3) and volume, then state the moles to 3 s.f.
    const c = pick(rng, [0.100, 0.200, 0.250, 0.400, 0.500, 0.800, 1.00, 1.50, 2.00]);
    const v = pick(rng, [25.0, 50.0, 100, 125, 200, 250, 400, 500]);
    const vText = sf(v, 3);
    const dm3 = v / 1000;
    const nText = sf(c * dm3, 3);
    const answer = clean(Number(nText) / dm3);
    return {
      ...base(this, `${s.formula}-${nText}mol-${vText}cm3`),
      prompt: `${nText} mol of ${s.name}, [[${s.formula}]], is dissolved in water to make ${vText} cm^{3} of solution. What is the concentration of the solution in mol/dm^{3}?`,
      answer,
      tolerance: { rel: 0.01 },
      units: 'mol/dm^{3}',
      sigFigs: { n: 3, mode: 'advise' },
      given: {},
      explanation: `First convert the volume to dm^{3}: ${vText} cm^{3} ÷ 1000 = ${formatNumber(dm3, 3)} dm^{3}. Concentration = moles ÷ volume = ${nText} mol ÷ ${formatNumber(dm3, 3)} dm^{3} = ${sf(answer)} mol/dm^{3}.`,
      sources: ['openstax-chem2e-ch3'],
    };
  },
};

const YIELD_PRODUCTS = [
  { formula: 'MgO', name: 'magnesium oxide' },
  { formula: 'CuSO4', name: 'copper(II) sulfate' },
  { formula: 'CaO', name: 'calcium oxide' },
  { formula: 'ZnCl2', name: 'zinc chloride' },
  { formula: 'NaCl', name: 'sodium chloride' },
  { formula: 'KNO3', name: 'potassium nitrate' },
];

const T_PERCENT_YIELD = {
  id: 'tpl-percent-yield', module: 'moles', topic: 'limiting-yield', objective: 'mol.percentage-yield', level: 3,
  generate(rng) {
    const p = pick(rng, YIELD_PRODUCTS);
    const theoretical = pick(rng, [8.00, 10.0, 12.0, 12.5, 16.0, 20.0, 25.0, 40.0, 50.0]);
    const pct = 55 + rng.int(41); // 55..95 %
    const actualText = sf((theoretical * pct) / 100, 3);
    const theoText = sf(theoretical, 3);
    const answer = clean((Number(actualText) / theoretical) * 100);
    return {
      ...base(this, `${p.formula}-${actualText}of${theoText}`),
      prompt: `A student expected to make ${theoText} g of ${p.name}, [[${p.formula}]], but only collected ${actualText} g. What is the percentage yield?`,
      answer,
      tolerance: { rel: 0.01 },
      units: '%',
      sigFigs: { n: 3, mode: 'advise' },
      given: {},
      explanation: `Percentage yield = actual mass ÷ theoretical mass × 100 = ${actualText} g ÷ ${theoText} g × 100 = ${sf(answer)}%.`,
      sources: ['openstax-chem2e-ch4'],
    };
  },
};

export const TEMPLATES = Object.freeze([
  T_MR, T_MASS_TO_MOLES, T_MOLES_TO_MASS, T_MOLES_TO_PARTICLES, T_SUBATOMIC, T_CONCENTRATION, T_PERCENT_YIELD,
]);
