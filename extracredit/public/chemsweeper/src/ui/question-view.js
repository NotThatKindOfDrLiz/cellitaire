// Renders one question in a dialog and resolves when the student continues or skips.
import { h, windowDialog, announce } from './dom.js';
import { render as renderMarkup } from '../chem/notation.js';
import { parseEquation } from '../chem/equation.js';
import { evaluate } from '../chem/calc.js';
import { checkAnswer } from '../learning/check.js';

export const LEVEL_NAMES = { 1: 'Recall', 2: 'Understanding', 3: 'Application', 4: 'Analysis' };
export const TYPE_NAMES = {
  mc: 'Multiple choice', multi: 'Select all that apply', tf: 'True or false',
  numeric: 'Calculation', balance: 'Balance the equation', order: 'Put in order',
};
const REPO_ISSUES = 'https://github.com/NotThatKindOfDrLiz/cellitaire/issues/new';

const md = (text) => renderMarkup(String(text ?? ''));

/**
 * @param {HTMLDialogElement} dialog
 * @param {object} opts { question, moduleTitle, rng, onResult(result) -> { rewardText?, extraNotes?: string[] }, onOpenPeriodicTable?, appVersion, contextLabel }
 * @returns Promise<{ outcome: 'answered'|'skipped', correct?: boolean }>
 */
export function askQuestion(dialog, opts) {
  const { question: q, moduleTitle, rng, onResult, onOpenPeriodicTable, appVersion, contextLabel } = opts;
  return new Promise((resolve) => {
    let done = false, settled = false, result = null;
    const finish = (value) => { if (settled) return; settled = true; dialog.close(); resolve(value); };
    const { body, actions } = windowDialog(dialog, {
      title: contextLabel || 'Lab question', titleId: 'question-title', paper: false,
      onClose: () => { if (!settled) { settled = true; resolve(done ? { outcome: 'answered', correct: result?.correct } : { outcome: 'skipped' }); } },
    });

    const chips = h('div', { class: 'chips' },
      h('span', { class: 'chip', text: moduleTitle }),
      h('span', { class: 'chip', text: LEVEL_NAMES[q.level] || `Level ${q.level}` }),
      h('span', { class: 'chip', text: TYPE_NAMES[q.type] || q.type }),
    );
    const prompt = h('p', { class: 'prompt', id: 'question-prompt' }, md(q.prompt));
    body.append(chips, prompt);

    if (q.given && Object.keys(q.given).length) {
      const given = h('p', { class: 'given' }, h('b', { text: 'Use: ' }));
      Object.entries(q.given).forEach(([k, v], i) => {
        // Relative atomic masses keep their school precision (16.0, not 16).
        const value = typeof v === 'number' && /^[A-Z][a-z]?$/.test(k) && Number.isInteger(v) ? v.toFixed(1) : String(v);
        if (i) given.append(' · ');
        given.append(md(k), ` = `, md(value));
      });
      body.append(given);
    }

    const input = buildInput(q, rng);
    body.append(input.node);

    const tools = h('div', { class: 'field-row' });
    let calc = null;
    if (q.calculator) {
      calc = buildCalculator();
      const toggle = h('button', { type: 'button', 'aria-expanded': 'false', text: 'Calculator' });
      toggle.addEventListener('click', () => {
        calc.node.hidden = !calc.node.hidden;
        toggle.setAttribute('aria-expanded', String(!calc.node.hidden));
        if (!calc.node.hidden) calc.focus();
      });
      tools.append(toggle);
    }
    if (q.periodicTable !== 'hidden' && onOpenPeriodicTable) {
      tools.append(h('button', { type: 'button', text: 'Periodic table', onclick: () => onOpenPeriodicTable() }));
    }
    if (tools.childElementCount) body.append(h('div', { class: 'calc-tools' }, tools));
    if (calc) body.append(calc.node);

    const feedback = h('div', { class: 'feedback', id: 'question-feedback', tabindex: '-1' });
    const report = buildReport(q, appVersion);
    body.append(feedback, report);

    const skip = h('button', { type: 'button', text: 'Skip for now' });
    const submit = h('button', { type: 'button', class: 'primary', text: 'Check answer' });
    const cont = h('button', { type: 'button', class: 'primary', text: 'Back to the sample', hidden: true });
    actions.append(skip, submit, cont);

    skip.addEventListener('click', () => finish({ outcome: 'skipped' }));
    cont.addEventListener('click', () => finish({ outcome: 'answered', correct: result?.correct }));
    submit.addEventListener('click', () => {
      if (done) return;
      const response = input.read();
      if (response.error) { showError(response.error); return; }
      let checked;
      try { checked = checkAnswer(q, response.value); }
      catch (err) { checked = { correct: false, feedback: ['This question could not be checked. Please report it.'], detail: {} }; console.error(err); }
      if (checked.retry) { showError(checked.feedback?.join(' ') || 'Please check your answer format.'); return; }
      done = true; result = checked;
      input.lock(checked);
      const extra = onResult ? onResult(checked) : {};
      showFeedback(checked, extra || {});
      submit.hidden = true; skip.hidden = true; cont.hidden = false;
      cont.focus();
    });
    body.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !done && e.target.matches('input[type="text"], input[inputmode]') && !e.target.closest('.calc')) {
        e.preventDefault(); submit.click();
      }
    });

    function showError(msg) {
      feedback.className = 'feedback bad';
      feedback.replaceChildren(h('strong', { text: 'Almost — check the format' }), h('p', {}, md(msg)));
      announce(msg);
    }

    function showFeedback(checked, extra) {
      feedback.className = `feedback ${checked.correct ? 'good' : 'bad'}`;
      const head = h('strong', { text: checked.correct ? 'Correct.' : 'Not quite.' });
      const nodes = [head];
      if (extra.rewardText) nodes.push(h('p', { class: 'reward', text: extra.rewardText }));
      for (const raw of checked.feedback || []) {
        const line = String(raw).replace(/^(Correct\.|Not quite\.)\s*/, '');
        if (line) nodes.push(h('p', {}, md(line)));
      }
      if (q.type === 'balance' && checked.detail?.atoms) nodes.push(atomTable(checked.detail.atoms, checked.detail.charge));
      // mc and numeric feedback already states the answer
      if (!checked.correct && !['mc', 'numeric'].includes(q.type)) nodes.push(correctAnswerNode(q));
      nodes.push(h('p', {}, h('b', { text: 'Why: ' }), md(q.explanation)));
      for (const note of extra.extraNotes || []) nodes.push(h('p', { class: 'unlock' }, md(note)));
      feedback.replaceChildren(...nodes);
      announce(`${checked.correct ? 'Correct.' : 'Not quite.'} ${extra.rewardText || ''}`);
    }

    dialog.showModal();
    input.focus();
  });
}

function correctAnswerNode(q) {
  const p = h('p', {}, h('b', { text: 'Answer: ' }));
  switch (q.type) {
    case 'mc': p.append(md(q.choices[q.answer].text)); break;
    case 'multi': q.answer.forEach((i, n) => { if (n) p.append('; '); p.append(md(q.choices[i].text)); }); break;
    case 'tf': p.append(q.answer ? 'True' : 'False'); break;
    case 'numeric': p.append(`${q.answer}${q.units ? ' ' : ''}`, q.units ? md(q.units) : ''); break;
    case 'balance': {
      const eq = parseEquation(q.equation);
      if (eq.ok) {
        const species = [...eq.reactants, ...eq.products];
        const arrow = eq.reversible ? ' <=> ' : ' -> ';
        const side = (list, offset) => list.map((s, k) => `${q.answer[offset + k] === 1 ? '' : q.answer[offset + k]}${s.formula}${s.state ? `(${s.state})` : ''}`).join(' + ');
        p.append(md(`[[${side(eq.reactants, 0)}${arrow}${side(eq.products, eq.reactants.length)}]]`));
        void species;
      }
      break;
    }
    case 'order': {
      const ol = h('ol');
      q.steps.forEach(s => ol.append(h('li', {}, md(s))));
      p.append(ol);
      break;
    }
    default: break;
  }
  return p;
}

function atomTable(atoms, charge) {
  const rows = Object.entries(atoms).map(([el, { left, right }]) =>
    h('tr', { class: left === right ? '' : 'mismatch' }, h('th', { scope: 'row', text: el }), h('td', { text: String(left) }), h('td', { text: String(right) })));
  if (charge && (charge.left !== 0 || charge.right !== 0)) {
    rows.push(h('tr', { class: charge.left === charge.right ? '' : 'mismatch' }, h('th', { scope: 'row', text: 'Charge' }), h('td', { text: String(charge.left) }), h('td', { text: String(charge.right) })));
  }
  return h('table', { class: 'atom-table' },
    h('caption', { class: 'sr-only', text: 'Atom count on each side of your equation' }),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Atom' }), h('th', { scope: 'col', text: 'Left' }), h('th', { scope: 'col', text: 'Right' }))),
    h('tbody', {}, rows));
}

/* ---------------- Inputs per question type ---------------- */
function buildInput(q, rng) {
  switch (q.type) {
    case 'mc': case 'tf': return choiceInput(q, rng, false);
    case 'multi': return choiceInput(q, rng, true);
    case 'numeric': return numericInput(q);
    case 'balance': return balanceInput(q);
    case 'order': return orderInput(q, rng);
    default: return { node: h('p', { text: 'Unsupported question type.' }), read: () => ({ error: 'Unsupported' }), lock() {}, focus() {} };
  }
}

function choiceInput(q, rng, multiple) {
  const isTf = q.type === 'tf';
  const options = isTf ? [{ text: 'True', value: true }, { text: 'False', value: false }]
    : q.choices.map((c, i) => ({ text: c.text, value: i }));
  const order = isTf ? options : rng.shuffle(options);
  const name = `q-${q.id}-${Math.floor(rng.next() * 1e9)}`;
  const fs = h('fieldset', { class: 'choices', 'aria-describedby': 'question-prompt' },
    h('legend', { text: multiple ? 'Select all that apply' : 'Choose one answer' }));
  const inputs = order.map((opt, k) => {
    const input = h('input', { type: multiple ? 'checkbox' : 'radio', name, value: String(k) });
    const label = h('label', { class: 'choice' }, input, h('span', { class: 'letter', text: isTf ? '' : 'ABCDE'[k] }), h('span', { class: 'choice-text' }, md(opt.text)));
    fs.append(label);
    return { input, label, opt };
  });
  return {
    node: fs,
    focus: () => inputs[0].input.focus(),
    read() {
      const picked = inputs.filter(x => x.input.checked).map(x => x.opt.value);
      if (!picked.length) return { error: multiple ? 'Select at least one option.' : 'Choose an answer first.' };
      return { value: multiple ? picked.sort((a, b) => a - b) : picked[0] };
    },
    lock(checked) {
      const correctSet = new Set(isTf ? [q.answer] : multiple ? q.answer : [q.answer]);
      inputs.forEach(({ input, label, opt }) => {
        input.disabled = true;
        if (correctSet.has(opt.value)) { label.classList.add('is-right'); label.append(h('span', { class: 'tag', text: '✓ Correct' })); }
        else if (input.checked) {
          label.classList.add('is-wrong'); label.append(h('span', { class: 'tag', text: '✗ Your choice' }));
        }
      });
      void checked;
    },
  };
}

function numericInput(q) {
  const id = `num-${q.id}`;
  const input = h('input', { type: 'text', id, inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'question-prompt num-help' });
  const node = h('div', {},
    h('div', { class: 'numeric-row' },
      h('label', { for: id, text: 'Your answer' }),
      input,
      q.units ? h('span', { class: 'units' }, md(q.units)) : null),
    h('p', { class: 'fine', id: 'num-help', text: 'Type a number only. Scientific notation is fine, e.g. 6.02e23 or 6.02 × 10^23.' }),
  );
  return {
    node, focus: () => input.focus(),
    read() { const v = input.value.trim(); return v ? { value: v } : { error: 'Type a number first.' }; },
    lock() { input.readOnly = true; },
  };
}

function balanceInput(q) {
  const eq = parseEquation(q.equation);
  if (!eq.ok) return { node: h('p', { text: 'This equation could not be displayed. Please report it.' }), read: () => ({ error: 'Unavailable' }), lock() {}, focus() {} };
  const row = h('div', { class: 'equation-row', role: 'group', 'aria-label': 'Equation with coefficient boxes' });
  const boxes = [];
  const addSide = (list, sideName) => list.forEach((s, k) => {
    if (k) row.append(h('span', { 'aria-hidden': 'true', text: '+' }));
    const label = `Coefficient for ${s.formula}${s.state ? ` (${s.state})` : ''} on the ${sideName}`;
    const box = h('input', { type: 'text', inputmode: 'numeric', class: 'coef', value: '', placeholder: '1', 'aria-label': label, maxlength: '3', autocomplete: 'off' });
    boxes.push(box);
    row.append(box, h('span', { class: 'chem-species' }, md(`[[${s.formula}${s.state ? `(${s.state})` : ''}]]`)));
  });
  addSide(eq.reactants, 'left');
  row.append(h('span', { 'aria-label': eq.reversible ? 'is in equilibrium with' : 'yields', text: eq.reversible ? '⇌' : '→' }));
  addSide(eq.products, 'right');
  const node = h('div', {}, row, h('p', { class: 'fine', text: 'Fill in whole-number coefficients. An empty box counts as 1. Change only the coefficients — formulas stay fixed.' + (q.lowestTerms ? ' Use the smallest whole numbers.' : '') }));
  return {
    node, focus: () => boxes[0]?.focus(),
    read() {
      const vals = [];
      for (const b of boxes) {
        const t = b.value.trim();
        if (t === '') { vals.push(1); continue; }
        if (!/^\d{1,3}$/.test(t)) return { error: 'Coefficients must be whole numbers like 1, 2 or 3.' };
        vals.push(Number(t));
      }
      return { value: vals };
    },
    lock() { boxes.forEach(b => { b.readOnly = true; }); },
  };
}

function orderInput(q, rng) {
  let order = rng.shuffle(q.steps.map((_, i) => i));
  if (order.every((v, i) => v === i)) order = order.slice().reverse();
  const list = h('ol', { class: 'order-list', 'aria-label': 'Steps in your order' });
  let locked = false;
  function draw(focusPos, focusDir) {
    list.replaceChildren(...order.map((stepIdx, pos) => {
      const up = h('button', { type: 'button', class: 'step-move', 'aria-label': `Move step up: ${plain(q.steps[stepIdx])}`, text: '↑', disabled: locked || pos === 0 });
      const down = h('button', { type: 'button', class: 'step-move', 'aria-label': `Move step down: ${plain(q.steps[stepIdx])}`, text: '↓', disabled: locked || pos === order.length - 1 });
      up.addEventListener('click', () => swap(pos, pos - 1, 'up'));
      down.addEventListener('click', () => swap(pos, pos + 1, 'down'));
      return h('li', {}, h('span', { class: 'step-n', text: `${pos + 1}.` }), h('span', { class: 'step', }, md(q.steps[stepIdx])), up, down);
    }));
    if (focusPos != null) {
      const li = list.children[focusPos];
      const btn = li?.querySelector(focusDir === 'up' ? 'button:not(:disabled)' : 'button:last-of-type:not(:disabled)') || li?.querySelector('button:not(:disabled)');
      btn?.focus();
    }
  }
  function swap(a, b, dir) {
    [order[a], order[b]] = [order[b], order[a]];
    draw(b, dir);
    announce(`Moved to position ${b + 1}.`);
  }
  draw();
  return {
    node: h('div', {}, h('p', { class: 'fine', text: 'Use the arrows to arrange the steps from first to last.' }), list),
    focus: () => list.querySelector('button:not(:disabled)')?.focus(),
    read: () => ({ value: order.slice() }),
    lock() { locked = true; draw(); [...list.children].forEach((li, pos) => li.classList.add(order[pos] === pos ? 'is-right' : 'is-wrong')); },
  };
}

function plain(markup) { return String(markup).replace(/\[\[|\]\]|[\^_]\{|\}/g, ''); }

function buildCalculator() {
  const input = h('input', { type: 'text', 'aria-label': 'Calculator expression', placeholder: 'e.g. 18.0 / (2*1.0 + 16.0)', autocomplete: 'off', spellcheck: 'false' });
  const out = h('output', { 'aria-live': 'polite' });
  const node = h('div', { class: 'calc', hidden: true },
    h('label', { class: 'fine', text: 'Calculator — supports + − × ÷ ^ ( ), e-notation, log, ln, sqrt' }), input,
    h('p', {}, h('b', { text: '= ' }), out));
  const run = () => {
    const v = input.value.trim();
    if (!v) { out.textContent = ''; return; }
    const r = evaluate(v);
    out.textContent = r.ok ? String(Number(r.value.toPrecision(10))) : r.error;
  };
  input.addEventListener('input', run);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } });
  return { node, focus: () => input.focus() };
}

function buildReport(q, appVersion) {
  const details = h('details', { class: 'fine report' });
  const text = `Question ID: ${q.id}\nContent version: ${q.v ?? 1}\nApp version: ${appVersion}\nWhat seems wrong:\n`;
  const area = h('textarea', { rows: '4', 'aria-label': 'Problem report text', value: text });
  area.value = text;
  const copy = h('button', { type: 'button', text: 'Copy report' });
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(area.value); copy.textContent = 'Copied'; }
    catch { area.select(); copy.textContent = 'Press Ctrl/Cmd + C to copy'; }
  });
  const url = `${REPO_ISSUES}?template=question.yml&title=${encodeURIComponent(`Question ${q.id}`)}`;
  details.append(
    h('summary', { text: 'Report a problem with this question' }),
    h('p', { text: 'No personal information is included. You can paste this into an email to your teacher, or open a report on GitHub (needs a free GitHub account).' }),
    area, h('div', { class: 'field-row' }, copy, h('a', { href: url, target: '_blank', rel: 'noopener', text: 'Open on GitHub' })),
  );
  return details;
}
