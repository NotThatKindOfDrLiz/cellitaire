// Settings dialog. Edits a copy of settings; the app applies and saves on "Save".
import { h, windowDialog } from './dom.js';
import { LEVEL_NAMES } from './question-view.js';

export const FREQUENCY_INFO = {
  classic: ['Classic', 'Pure Minesweeper. No chemistry questions (you can still ask for one).'],
  casual: ['Casual', 'An occasional question.'],
  balanced: ['Balanced', 'Regular questions at natural pauses.'],
  study: ['Study', 'Frequent questions.'],
};

export function openSettings(dialog, { settings, modules, onSave, onExport, onImport, onReset, storageOk }) {
  const s = structuredClone(settings);
  const { body, actions } = windowDialog(dialog, { title: 'Settings', titleId: 'settings-title' });

  // --- Chemistry
  const freq = h('fieldset', {}, h('legend', { text: 'How often chemistry questions appear' }),
    h('div', { class: 'radio-cards' }, Object.entries(FREQUENCY_INFO).map(([k, [label, desc]]) =>
      h('label', {}, h('input', { type: 'radio', name: 'freq', value: k, checked: s.frequency === k, onchange: () => { s.frequency = k; } }),
        h('span', {}, h('b', { text: label }), h('small', { text: desc }))))));

  const levels = h('fieldset', {}, h('legend', { text: 'Chemistry difficulty' }),
    h('p', { class: 'fine', text: 'Separate from board difficulty: easy boards can have hard questions, and the other way round.' }),
    h('div', { class: 'field-row' }, [1, 2, 3, 4].map(n => h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: s.chemLevels.includes(n), onchange: (e) => {
        s.chemLevels = e.target.checked ? [...new Set([...s.chemLevels, n])].sort() : s.chemLevels.filter(x => x !== n);
      } }), `${n}. ${LEVEL_NAMES[n]}`))));

  const topics = h('fieldset', {}, h('legend', { text: 'Topics I’m studying' }),
    h('div', { class: 'field-row' },
      h('button', { type: 'button', text: 'All', onclick: () => { s.modules = modules.filter(m => m.available).map(m => m.id); syncTopics(); } }),
      h('button', { type: 'button', text: 'None', onclick: () => { s.modules = []; syncTopics(); } })),
    h('div', { class: 'field-row', id: 'topic-boxes' }));
  function syncTopics() {
    topics.querySelector('#topic-boxes').replaceChildren(...modules.map(m => h('label', { class: 'check' },
      h('input', { type: 'checkbox', disabled: !m.available, checked: s.modules.includes(m.id), onchange: (e) => {
        s.modules = e.target.checked ? [...new Set([...s.modules, m.id])] : s.modules.filter(x => x !== m.id);
      } }), m.title + (m.available ? '' : ' (coming later)'))));
  }
  syncTopics();

  // --- Game
  const game = h('fieldset', {}, h('legend', { text: 'Game' }),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s.noGuess, onchange: (e) => { s.noGuess = e.target.checked; } }),
      'No-guess samples (every board can be solved by logic alone)'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s.assisted, onchange: (e) => { s.assisted = e.target.checked; } }),
      'Assisted mode (adds the Containment Shield; wins are marked as assisted)'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s.timer, onchange: (e) => { s.timer = e.target.checked; } }), 'Show the timer'),
    h('div', { class: 'field-row' }, h('label', {}, 'Tap on touchscreens: ',
      h('select', { onchange: (e) => { s.input = e.target.value; } },
        h('option', { value: 'reveal', selected: s.input === 'reveal', text: 'reveals (long-press marks)' }),
        h('option', { value: 'flag', selected: s.input === 'flag', text: 'marks hazards (long-press reveals)' })))),
  );

  // --- Display
  const display = h('fieldset', {}, h('legend', { text: 'Display and accessibility' }),
    h('div', { class: 'field-row' },
      h('label', {}, 'Theme ', h('select', { onchange: (e) => { s.theme = e.target.value; } },
        ['system', 'light', 'dark'].map(v => h('option', { value: v, selected: s.theme === v, text: { system: 'Match my device', light: 'Light', dark: 'Dark' }[v] })))),
      h('label', {}, 'Motion ', h('select', { onchange: (e) => { s.reducedMotion = e.target.value; } },
        ['system', 'on', 'off'].map(v => h('option', { value: v, selected: s.reducedMotion === v, text: { system: 'Match my device', on: 'Reduce motion', off: 'Full motion' }[v] })))),
    ),
  );

  // --- Progress
  const progress = h('fieldset', {}, h('legend', { text: 'Your progress' }),
    h('p', { class: 'fine', text: storageOk
      ? 'Progress is saved only in this browser on this device. Clearing your browser data erases it. Export a copy to move it to another device.'
      : 'This browser is not letting ChemSweeper save (private browsing?). Progress will be lost when you close the tab. Export a copy to keep it.' }),
    h('div', { class: 'field-row' },
      h('button', { type: 'button', text: 'Export progress', onclick: onExport }),
      h('button', { type: 'button', text: 'Import progress', onclick: onImport }),
      h('button', { type: 'button', text: 'Delete all progress…', onclick: onReset })));

  body.append(freq, levels, topics, game, display, progress);
  const cancel = h('button', { type: 'button', text: 'Cancel', onclick: () => dialog.close() });
  const save = h('button', { type: 'button', class: 'primary', text: 'Save', onclick: () => {
    if (!s.chemLevels.length) s.chemLevels = [1, 2, 3, 4];
    onSave(s); dialog.close();
  } });
  actions.append(cancel, save);
  dialog.showModal();
}
