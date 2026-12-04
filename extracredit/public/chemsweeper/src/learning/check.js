// Answer checking for every question type. Pure module.
//
// checkAnswer(question, response) -> { correct, detail, feedback: string[] }
// Feedback strings may contain content markup ([[...]], ^{...}); render them with chem/notation.js.
// The UI should show question.explanation after every answer; feedback here is the
// response-specific part (what was wrong, what to fix).

import { checkNumeric, formatNumber } from '../chem/numeric.js';
import { parseEquation, checkBalance } from '../chem/equation.js';

const letter = (i) => String.fromCharCode(65 + i);

function choiceLabel(q, i) {
  const c = q.choices?.[i];
  return c ? `${letter(i)} (${c.text})` : letter(i);
}

function isIndex(q, i) {
  return Number.isInteger(i) && i >= 0 && i < (q.choices?.length ?? 0);
}

function invalid(message, detail = {}) {
  return { correct: false, detail: { invalid: true, ...detail }, feedback: [message] };
}

function checkMc(q, response) {
  if (!isIndex(q, response)) return invalid('Choose one of the options first.');
  const correct = response === q.answer;
  const detail = { chosen: response, answer: q.answer };
  if (correct) return { correct, detail, feedback: ['Correct.'] };
  const feedback = [`Not quite. You chose ${choiceLabel(q, response)}.`];
  const why = q.choices[response]?.why;
  if (why) feedback.push(why);
  feedback.push(`The correct answer is ${choiceLabel(q, q.answer)}.`);
  return { correct, detail, feedback };
}

function checkMulti(q, response) {
  if (!Array.isArray(response) || response.some((i) => !isIndex(q, i))) {
    return invalid('Choose the options you think are correct first.');
  }
  const chosen = [...new Set(response)].sort((a, b) => a - b);
  const answer = [...new Set(q.answer)].sort((a, b) => a - b);
  if (chosen.length === 0) return invalid('Choose at least one option.');
  const missed = answer.filter((i) => !chosen.includes(i));
  const extra = chosen.filter((i) => !answer.includes(i));
  const correct = missed.length === 0 && extra.length === 0;
  const detail = { chosen, answer, missed, extra };
  if (correct) {
    return { correct, detail, feedback: [answer.length === 1 ? 'Correct.' : `Correct: you found all ${answer.length}.`] };
  }
  const feedback = [];
  const right = chosen.length - extra.length;
  feedback.push(right > 0
    ? `You got ${right} of ${answer.length} right, but this needs exactly the right set.`
    : 'Not quite. None of the options you chose are correct.');
  if (missed.length) feedback.push(`You missed: ${missed.map((i) => choiceLabel(q, i)).join('; ')}.`);
  if (extra.length) {
    feedback.push(`${extra.length === 1 ? 'This one is' : 'These are'} not correct: ${extra.map((i) => choiceLabel(q, i)).join('; ')}.`);
    for (const i of extra) if (q.choices[i]?.why) feedback.push(`${letter(i)}: ${q.choices[i].why}`);
  }
  return { correct, detail, feedback };
}

function checkTf(q, response) {
  if (typeof response !== 'boolean') return invalid('Choose true or false first.');
  const correct = response === q.answer;
  const detail = { chosen: response, answer: q.answer };
  if (correct) return { correct, detail, feedback: ['Correct.'] };
  return { correct, detail, feedback: [`Not quite. This statement is ${q.answer ? 'true' : 'false'}.`] };
}

function stripUnits(text, units) {
  if (typeof text !== 'string' || !units) return text;
  const t = text.trim();
  const plain = units.replace(/\^\{([^}]*)\}/g, '^$1').replace(/[{}]/g, '');
  for (const u of new Set([units, plain, plain.replace(/\^/g, '')])) {
    if (u && t.endsWith(u) && t.length > u.length) return t.slice(0, -u.length).trim();
  }
  return t;
}

function displayAnswer(q) {
  const n = q.sigFigs?.n;
  const num = Number.isInteger(q.answer) && !n ? String(q.answer) : formatNumber(q.answer, n);
  if (!q.units) return num;
  if (q.units === '%') return `${num}%`;
  return `${num} ${q.units}`;
}

function checkNumericQ(q, response) {
  if (typeof response === 'number') response = String(response);
  if (typeof response !== 'string' || response.trim() === '') return invalid('Type your answer in the box first.');
  const r = checkNumeric(stripUnits(response, q.units), { answer: q.answer, tolerance: q.tolerance, sigFigs: q.sigFigs });
  const detail = { value: r.value, closeness: r.closeness, expected: q.answer, display: displayAnswer(q) };
  if (r.error) return { correct: false, detail: { ...detail, invalid: true, error: r.error }, feedback: [r.error] };
  const feedback = [];
  if (r.correct) {
    feedback.push('Correct.');
    if (r.sigFigNote) feedback.push(r.sigFigNote);
  } else if (r.closeness !== 'off' && r.sigFigNote) {
    // value right, sig figs required and wrong
    feedback.push('Your value is right, but the number of significant figures is not.');
    feedback.push(r.sigFigNote);
  } else {
    feedback.push(`Not quite. The answer is ${displayAnswer(q)}.`);
    if (r.hint) feedback.push(r.hint);
    if (r.sigFigNote && q.sigFigs?.mode === 'require') feedback.push(r.sigFigNote);
  }
  if (r.sigFigNote) detail.sigFigNote = r.sigFigNote;
  return { correct: r.correct, detail, feedback };
}

function checkBalanceQ(q, response) {
  const eq = parseEquation(q.equation);
  if (!eq.ok) return invalid(`This question's equation could not be read (${eq.error}).`);
  const species = [...eq.reactants, ...eq.products];
  if (!Array.isArray(response) || response.length !== species.length) {
    return invalid(`Enter a coefficient for each of the ${species.length} substances.`);
  }
  const coefs = response.map((c) => (typeof c === 'string' && c.trim() !== '' ? Number(c) : c));
  const feedback = [];
  const bad = [];
  coefs.forEach((c, i) => {
    const f = `[[${species[i].formula}]]`;
    if (typeof c !== 'number' || !Number.isInteger(c)) bad.push(`Use whole numbers only: the coefficient for ${f} isn't a whole number.`);
    else if (c === 0) bad.push(`A coefficient of 0 would remove ${f} from the equation. Every substance needs a coefficient of at least 1.`);
    else if (c < 0) bad.push(`Coefficients can't be negative (look at ${f}). They count how many particles react or form.`);
  });
  if (bad.length) {
    return { correct: false, detail: { invalid: true, coefficients: coefs }, feedback: bad };
  }
  const res = checkBalance(eq, coefs);
  const requireLowest = q.lowestTerms !== false;
  const correct = res.balanced && (!requireLowest || res.lowestTerms);
  const detail = {
    coefficients: coefs,
    balanced: res.balanced,
    lowestTerms: res.lowestTerms,
    atoms: res.atoms,
    charge: res.charge,
    problems: res.problems,
  };
  const g = coefs.reduce((a, b) => gcd(a, b), 0);
  if (correct) {
    feedback.push('Balanced. Every atom is the same on both sides.');
    if (!res.lowestTerms) feedback.push(`It is also correct to divide every coefficient by ${g}: ${coefs.map((c) => c / g).join(', ')}.`);
  } else if (res.balanced) {
    feedback.push(`Every atom balances, but the coefficients can all be divided by ${g}. Use the smallest whole numbers: ${coefs.map((c) => c / g).join(', ')}.`);
  } else {
    feedback.push('Not balanced yet.');
    feedback.push(...res.problems);
  }
  return { correct, detail, feedback };
}

function gcd(a, b) {
  a = Math.abs(a); b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

function checkOrder(q, response) {
  const n = q.steps?.length ?? 0;
  if (!Array.isArray(response) || response.length !== n
    || new Set(response).size !== n || response.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) {
    return invalid('Put every step in order first.');
  }
  const positions = response.map((stepIndex, pos) => stepIndex === pos);
  const right = positions.filter(Boolean).length;
  const correct = right === n;
  const detail = { order: response, positionsCorrect: positions };
  if (correct) return { correct, detail, feedback: ['Correct. All the steps are in the right order.'] };
  const feedback = [`${right} of ${n} steps are in the right place.`];
  const first = positions.indexOf(false);
  feedback.push(`Step ${first + 1} should be: "${q.steps[first]}"`);
  return { correct, detail, feedback };
}

const CHECKERS = { mc: checkMc, multi: checkMulti, tf: checkTf, numeric: checkNumericQ, balance: checkBalanceQ, order: checkOrder };

/** checkAnswer(question, response) -> { correct, detail, feedback } */
export function checkAnswer(question, response) {
  const fn = question && Object.hasOwn(CHECKERS, question.type) ? CHECKERS[question.type] : null;
  if (!fn) return invalid("This question type can't be checked.");
  return fn(question, response);
}
