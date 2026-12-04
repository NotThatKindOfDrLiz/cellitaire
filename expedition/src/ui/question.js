// The question dialog. Resolves with true/false once the player has answered and pressed Continuer.
// It cannot be dismissed without answering (no ×, Escape blocked).
import { h, frame, open, announce, fr } from './dom.js';
import { renderFigure } from './figure.js';
import { checkAnswer } from '../learning/learning.js';

const shuffleUntilDifferent = (arr, rng) => {
  if (arr.length < 2) return arr.slice();
  for (let k = 0; k < 10; k++) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    if (out.some((s, i) => s !== arr[i])) return out;
  }
  return arr.slice().reverse();
};

/**
 * askQuestion(dialog, q, { tag, regionColor, rng, reward(correct) -> string|null })
 */
export function askQuestion(dialog, q, { tag, regionColor, rng = Math.random, reward = () => null }) {
  return new Promise((resolve) => {
    const title = q.type === 'vf' ? 'Vrai ou faux ?' : q.type === 'ordre' ? 'Remets dans l’ordre' : q.type === 'raisonnement' ? 'Raisonne' : 'Question';
    const { body, actions } = frame(dialog, { title, tag, closable: false });
    if (regionColor) dialog.style.setProperty('--region', regionColor);
    const form = h('form', { onsubmit: (e) => { e.preventDefault(); submit(); } });
    body.append(form);
    if (q.figure) form.append(renderFigure(q.figure));
    if (q.type === 'raisonnement') {
      form.append(h('div', { class: 'reason' },
        h('p', {}, h('b', { text: 'Je vois que ' }), q.vois),
        h('p', {}, h('b', { text: 'Or je sais que ' }), q.sais),
        h('p', {}, h('b', { text: 'Donc j’en déduis que…' }))));
    }
    const promptId = `q-prompt-${q.id}`;
    form.prepend(h('p', { class: 'prompt', id: promptId, text: q.prompt }));

    let getAnswer, showResult;
    if (q.type === 'qcm' || q.type === 'raisonnement' || q.type === 'vf') {
      const opts = q.type === 'vf' ? [['Vrai', true], ['Faux', false]] : q.choices.map((c, i) => [c, i]);
      const set = h('fieldset', { class: 'choices', 'aria-labelledby': promptId });
      const inputs = opts.map(([text, value], i) => {
        const input = h('input', { type: 'radio', name: 'answer', value: String(i) });
        const why = h('span', { class: 'why', hidden: true });
        const lab = h('label', { class: 'choice' }, input, h('span', {}, h('span', { text }), why));
        set.append(lab);
        input.addEventListener('change', () => { submitBtn.disabled = false; });
        return { input, lab, why, value };
      });
      form.append(set);
      getAnswer = () => inputs.find(x => x.input.checked)?.value;
      showResult = (correct, given) => {
        inputs.forEach((x, i) => {
          x.input.disabled = true;
          const isRight = q.type === 'vf' ? x.value === q.vrai : x.value === q.answer;
          if (isRight) x.lab.classList.add('right');
          else if (x.value === given) x.lab.classList.add('wrong');
          const note = q.why?.[i];
          if (note && (isRight || x.value === given)) { x.why.textContent = fr(note); x.why.hidden = false; }
        });
      };
    } else if (q.type === 'ordre') {
      let order = shuffleUntilDifferent(q.steps, rng);
      const list = h('ol', { class: 'order', 'aria-labelledby': promptId });
      const draw = (focus) => {
        list.replaceChildren(...order.map((step, i) => {
          const up = h('button', { type: 'button', 'aria-label': `Monter « ${step} »`, text: '↑', disabled: i === 0, onclick: () => { [order[i - 1], order[i]] = [order[i], order[i - 1]]; draw(`up-${i - 1}`); } });
          const down = h('button', { type: 'button', 'aria-label': `Descendre « ${step} »`, text: '↓', disabled: i === order.length - 1, onclick: () => { [order[i + 1], order[i]] = [order[i], order[i + 1]]; draw(`down-${i + 1}`); } });
          up.dataset.k = `up-${i}`; down.dataset.k = `down-${i}`;
          return h('li', {}, h('span', { class: 'n', text: String(i + 1) }), h('span', { class: 't', text: step }), up, down);
        }));
        if (focus) {
          const btn = list.querySelector(`[data-k="${focus}"]`);
          (btn && !btn.disabled ? btn : list.querySelector(`[data-k="${focus.startsWith('up') ? 'down' : 'up'}-${focus.split('-')[1]}"]`))?.focus();
        }
      };
      draw();
      form.append(list);
      getAnswer = () => order.slice();
      showResult = () => {
        list.classList.add('checked');
        list.querySelectorAll('button').forEach(b => { b.disabled = true; });
        [...list.children].forEach((li, i) => li.classList.add(order[i] === q.steps[i] ? 'right' : 'wrong'));
      };
    }

    const submitBtn = h('button', { type: 'button', class: 'primary', text: 'Valider', disabled: q.type !== 'ordre', onclick: () => submit() });
    actions.append(submitBtn);

    function submit() {
      const given = getAnswer();
      if (given === undefined) return;
      const correct = checkAnswer(q, given);
      showResult(correct, given);
      const msg = reward(correct);
      const fb = h('div', { class: `feedback ${correct ? 'good' : 'bad'}`, role: 'status' },
        h('p', { class: 'verdict', text: correct ? 'Exact !' : 'Pas tout à fait.' }),
        msg ? h('p', { class: 'reward', text: msg }) : null,
        q.type === 'ordre' && !correct ? h('div', {}, h('p', { text: 'Le bon ordre :' }), h('ol', {}, q.steps.map(st => h('li', { text: st })))) : null,
        h('p', { text: q.explanation }));
      form.append(fb);
      announce(`${correct ? 'Exact !' : 'Pas tout à fait.'} ${msg || ''} ${q.explanation}`);
      const next = h('button', { type: 'button', class: 'primary', text: 'Continuer', onclick: () => { dialog.close(); resolve(correct); } });
      actions.replaceChildren(next);
      next.focus();
    }
    open(dialog);
    dialog.querySelector('input, .order button:not(:disabled), button.primary')?.focus();
  });
}
