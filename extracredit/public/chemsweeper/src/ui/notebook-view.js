// Lab Notebook: chapters, periodic table, progress, review queue, glossary, achievements, instruments.
// Essential reference material is never locked behind gameplay.
import { h, windowDialog } from './dom.js';
import { render as renderMarkup } from '../chem/notation.js';
import { renderPeriodicTable } from './periodic-view.js';
import { ACHIEVEMENTS } from '../meta/achievements.js';
import { INSTRUMENTS } from '../meta/instruments.js';

const md = (t) => renderMarkup(String(t ?? ''));
const TABS = [
  ['chapters', 'Chapters'], ['periodic', 'Periodic table'], ['progress', 'My progress'],
  ['review', 'Review'], ['glossary', 'Glossary'], ['achievements', 'Achievements'], ['instruments', 'Instruments'],
];

/**
 * ctx: { content, save, summary, dueItems: [{ key, title, module, stage }], onPractise(keys|null), startTab, startModule }
 */
export function openNotebook(dialog, ctx) {
  const { body, actions } = windowDialog(dialog, { title: 'Lab Notebook', titleId: 'notebook-title', bodyClass: 'nb' });
  body.classList.remove('dialog-body');
  body.classList.add('notebook-shell');
  const tablist = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Notebook sections' });
  const panel = h('div', { class: 'notebook-panel', role: 'tabpanel', tabindex: '-1' });
  body.append(tablist, panel);
  let current = ctx.startTab || 'chapters';
  const tabButtons = TABS.map(([id, label]) => {
    const b = h('button', { type: 'button', role: 'tab', id: `nb-tab-${id}`, 'aria-selected': String(id === current), tabindex: id === current ? '0' : '-1', text: label });
    b.addEventListener('click', () => show(id, true));
    return b;
  });
  tablist.append(...tabButtons);
  tablist.addEventListener('keydown', (e) => {
    const idx = TABS.findIndex(([id]) => id === current);
    const dir = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    const next = TABS[(idx + dir + TABS.length) % TABS.length][0];
    show(next, true);
    tabButtons.find(b => b.id === `nb-tab-${next}`).focus();
  });

  function show(id, fromUser) {
    current = id;
    tabButtons.forEach(b => { const on = b.id === `nb-tab-${id}`; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    panel.setAttribute('aria-labelledby', `nb-tab-${id}`);
    const views = { chapters, periodic, progress, review, glossary, achievements, instruments };
    panel.replaceChildren(views[id]());
    if (fromUser) panel.scrollTop = 0;
  }

  /* ---- Chapters ---- */
  function chapters() {
    const mods = ctx.content.modules.filter(m => ctx.content.notebook[m.id]);
    let active = ctx.startModule && ctx.content.notebook[ctx.startModule] ? ctx.startModule : mods[0]?.id;
    const nav = h('nav', { class: 'notebook-nav', 'aria-label': 'Chapters' });
    const page = h('article', { class: 'notebook-page', tabindex: '-1' });
    const wrap = h('div', { class: 'notebook-body' }, nav, page);
    function drawNav() {
      nav.replaceChildren(...ctx.content.modules.map(m => {
        const has = Boolean(ctx.content.notebook[m.id]);
        const mastery = ctx.summary?.modules?.[m.id]?.mastery;
        const b = h('button', { type: 'button', disabled: !has, 'aria-current': String(m.id === active) },
          m.title, has && mastery != null ? h('span', { class: 'sr-only', text: `, ${Math.round(mastery * 100)} percent mastery` }) : null,
          has ? null : h('small', { text: ' (coming later)' }));
        b.addEventListener('click', () => { active = m.id; drawNav(); drawPage(); page.focus(); });
        return b;
      }));
    }
    function drawPage() {
      const nb = ctx.content.notebook[active];
      if (!nb) { page.replaceChildren(h('p', { text: 'This chapter is coming later.' })); return; }
      const mod = ctx.content.modules.find(m => m.id === active);
      const misconByid = Object.fromEntries((ctx.content.curriculum[active]?.misconceptions || []).map(m => [m.id, m]));
      const topicsById = Object.fromEntries((ctx.content.curriculum[active]?.topics || []).map(t => [t.id, t]));
      const parts = [h('h2', { text: nb.title || mod.title }), h('p', {}, md(nb.summary))];
      const sum = ctx.summary?.modules?.[active];
      if (sum && sum.encountered) parts.push(h('p', { class: 'fine' }, `Your practice in this chapter: ${sum.practised} of ${sum.total} questions answered correctly at least once · estimated mastery `, meter(sum.mastery)));
      const byTopic = new Map();
      for (const c of nb.concepts || []) { if (!byTopic.has(c.topic)) byTopic.set(c.topic, []); byTopic.get(c.topic).push(c); }
      for (const [topic, concepts] of byTopic) {
        parts.push(h('h3', { text: topicsById[topic]?.title || concepts[0].title }));
        for (const c of concepts) {
          if (topicsById[topic]?.title && c.title !== topicsById[topic].title) parts.push(h('h4', { text: c.title }));
          for (const para of c.body || []) parts.push(h('p', {}, md(para)));
        }
      }
      if (nb.formulas?.length) {
        parts.push(h('h3', { text: 'Key formulas' }));
        parts.push(h('dl', {}, nb.formulas.flatMap(f => [h('dt', {}, h('b', { text: f.name + ': ' }), md(f.expression)), h('dd', {}, md(f.meaning))])));
      }
      if (nb.workedExamples?.length) {
        parts.push(h('h3', { text: 'Worked examples' }));
        for (const w of nb.workedExamples) {
          parts.push(h('div', { class: 'worked' }, h('h4', { text: w.title }), h('p', {}, md(w.problem)),
            h('ol', {}, (w.steps || []).map(s => h('li', {}, md(s)))), h('p', {}, h('b', { text: 'Answer: ' }), md(w.answer))));
        }
      }
      const mis = (nb.misconceptions || []).map(id => misconByid[id]).filter(Boolean);
      if (mis.length) {
        parts.push(h('h3', { text: 'Common misconceptions' }));
        parts.push(h('ul', {}, mis.map(m => h('li', {}, h('b', { text: 'Not quite: ' }), md(m.text), h('br'), h('b', { text: 'Better: ' }), md(m.correction)))));
      }
      if (nb.sources?.length) {
        parts.push(h('h3', { text: 'Sources' }));
        parts.push(h('ul', { class: 'fine' }, nb.sources.map(id => ctx.content.references[id]).filter(Boolean)
          .map(r => h('li', {}, h('a', { href: r.url, target: '_blank', rel: 'noopener', text: r.title }), ` — ${r.publisher}`))));
      }
      parts.push(h('p', { class: 'fine', text: 'Written with AI assistance and checked by automated tests; not yet reviewed by a chemistry teacher. If something disagrees with your teacher or textbook, go with them — and please report it.' }));
      page.replaceChildren(...parts);
    }
    drawNav(); drawPage();
    return wrap;
  }

  /* ---- Periodic table ---- */
  function periodic() {
    const box = h('div', { class: 'dialog-body paper' });
    renderPeriodicTable(box, ctx.content.elements, { collected: ctx.save.discoveries });
    const n = Object.keys(ctx.save.discoveries).filter(k => !k.includes(':')).length;
    box.prepend(h('p', { class: 'fine', text: `★ marks element specimens you have collected by completing samples (${n} so far). Every element’s data is always available — collecting is just for fun.` }));
    return box;
  }

  /* ---- Progress ---- */
  function progress() {
    const box = h('div', { class: 'dialog-body paper' });
    const s = ctx.summary;
    box.append(h('p', { class: 'fine', text: 'These estimates reflect how you have done on ChemSweeper questions. They are not a grade and do not cover everything your course assesses.' }));
    const rows = ctx.content.modules.filter(m => s.modules[m.id]?.total).map(m => {
      const c = s.modules[m.id];
      return h('tr', {}, h('th', { scope: 'row', text: m.title }), h('td', { text: `${c.encountered} / ${c.total}` }), h('td', { text: String(c.practised) }), h('td', {}, meter(c.mastery)), h('td', { text: String(c.needsReview + c.dueCount) }));
    });
    box.append(h('table', { class: 'progress-table' },
      h('caption', { class: 'sr-only', text: 'Progress by chapter' }),
      h('thead', {}, h('tr', {}, ['Chapter', 'Seen', 'Answered correctly', 'Estimated mastery', 'To review'].map(t => h('th', { scope: 'col', text: t })))),
      h('tbody', {}, rows)));
    const learning = ctx.save.learning;
    box.append(h('p', { text: `Questions answered: ${learning.answered} · correct first time or later: ${learning.correct} · energy: ${learning.energy} kJ` }));
    box.append(h('h3', { text: 'How mastery works' }),
      h('p', { text: 'Each question moves up a level when you answer it correctly, and comes back later to check it stuck. Answers you get right straight after reading an explanation count for less than answers you recall on your own after a gap. Reaching the top levels also needs a day or more between correct answers.' }));
    return box;
  }

  /* ---- Review ---- */
  function review() {
    const box = h('div', { class: 'dialog-body paper' });
    const due = ctx.dueItems;
    box.append(h('p', { text: due.length ? `${due.length} question${due.length === 1 ? ' is' : 's are'} ready for review. Practising them now helps them stick.` : 'Nothing is due for review right now. Nice — come back after a few more questions.' }));
    if (due.length) {
      box.append(h('button', { type: 'button', class: 'primary', text: `Practise ${Math.min(10, due.length)} now`, onclick: () => { dialog.close(); ctx.onPractise(due.slice(0, 10).map(d => d.key)); } }));
      const byModule = new Map();
      due.forEach(d => { if (!byModule.has(d.moduleTitle)) byModule.set(d.moduleTitle, []); byModule.get(d.moduleTitle).push(d); });
      for (const [title, items] of byModule) {
        box.append(h('h3', { text: title }), h('ul', {}, items.slice(0, 12).map(d => h('li', {}, d.title, h('span', { class: 'fine', text: d.stage === 'needs-review' ? ' — needs review' : ' — due' })))));
      }
    }
    return box;
  }

  /* ---- Glossary ---- */
  function glossary() {
    const box = h('div', { class: 'dialog-body paper' });
    const terms = [];
    for (const m of ctx.content.modules) for (const g of ctx.content.notebook[m.id]?.glossary || []) terms.push({ ...g, module: m.title });
    terms.sort((a, b) => a.term.localeCompare(b.term));
    const search = h('input', { type: 'search', 'aria-label': 'Search the glossary', placeholder: 'Search terms…' });
    const list = h('dl', {});
    const draw = () => {
      const q = search.value.trim().toLowerCase();
      list.replaceChildren(...terms.filter(t => !q || t.term.toLowerCase().includes(q) || t.definition.toLowerCase().includes(q))
        .flatMap(t => [h('dt', {}, h('b', {}, md(t.term))), h('dd', {}, md(t.definition), h('span', { class: 'fine', text: ` (${t.module})` }))]));
    };
    search.addEventListener('input', draw);
    draw();
    box.append(search, list);
    return box;
  }

  /* ---- Achievements ---- */
  function achievements() {
    const box = h('div', { class: 'dialog-body paper' });
    box.append(h('p', { class: 'fine', text: 'Achievements celebrate progress. None of them need streaks, speed or a perfect record.' }));
    box.append(h('ul', { class: 'achievements' }, ACHIEVEMENTS.map(a => {
      const got = ctx.save.achievements[a.id];
      return h('li', {}, h('b', { text: `${got ? '★' : '☆'} ${a.title}` }), h('span', { class: 'sr-only', text: got ? ' (earned)' : ' (not yet earned)' }), h('br'), h('span', { class: 'fine', text: a.description }));
    })));
    return box;
  }

  /* ---- Instruments ---- */
  function instruments() {
    const box = h('div', { class: 'dialog-body paper' });
    box.append(h('p', { text: 'The instruments in ChemSweeper are game tools inspired by real lab equipment. The game’s “hazards”, “energy” and “instruments” are fictional — they do not describe how real chemicals or instruments behave.' }));
    for (const ins of Object.values(INSTRUMENTS)) {
      box.append(h('h3', { text: ins.name }), h('p', {}, h('b', { text: 'In the game: ' }), ins.game), h('p', {}, h('b', { text: 'In a real lab: ' }), ins.real));
    }
    return box;
  }

  actions.append(h('button', { type: 'button', class: 'primary', text: 'Close notebook', onclick: () => dialog.close() }));
  show(current);
  dialog.showModal();
  return { show };
}

export function meter(value) {
  const pct = Math.round((value || 0) * 100);
  const bar = h('span', {}); bar.style.width = `${pct}%`;
  return h('span', {}, h('span', { class: 'meter', role: 'img', 'aria-label': `${pct} percent` }, bar), ` ${pct}%`);
}
