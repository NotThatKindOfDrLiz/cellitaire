// Expédition SVT: map, puzzle rooms, question checkpoints, notebook.
import { parseLevel, move, isWon, cellAt, allOnPads } from './engine/puzzle.js';
import { solve } from './engine/solver.js';
import { pickQuestion, recordAnswer, chapterStats } from './learning/learning.js';
import { load, store, newSave, starsFor, MAX_HINTS, JOURNEY_LEVELS, OPEN_REGIONS } from './save.js';
import { EXPEDITIONS, REGIONS, LEVELS_PER_REGION } from './regions.js';
import { $, h, frame, open, announce, dayNumber } from './ui/dom.js';
import { askQuestion } from './ui/question.js';

const storage = (() => { try { localStorage.setItem('expedition.t', '1'); localStorage.removeItem('expedition.t'); return localStorage; } catch { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; } })();

let LEVELS = [];
let QUESTIONS = [];
let save = null;
let game = null;      // { index, board, state, history: [], usedHint, busy }
let screen = 'map';

const screenEl = () => $('screen');
const regionOf = (i) => Math.floor(i / LEVELS_PER_REGION) + 1;
const roomOf = (i) => (i % LEVELS_PER_REGION) + 1;
const persist = () => store(storage, save);
const isOpen = (r) => OPEN_REGIONS.includes(r);
const firstOf = (r) => (r - 1) * LEVELS_PER_REGION;
/** The furthest level the player may play in level i's part of the game (journey or open region). */
const frontierFor = (i) => { const r = regionOf(i); return isOpen(r) ? firstOf(r) + Math.min(save.open[r] || 0, LEVELS_PER_REGION - 1) : save.unlocked; };
const playable = (i) => i >= 0 && i < LEVELS.length && i <= frontierFor(i);
const unlockedChapters = () => { const top = save.finished ? 6 : Math.min(6, regionOf(Math.min(save.unlocked, JOURNEY_LEVELS - 1))); return [1, 2, 3, 4, 5, 6].filter(c => c <= top).concat(OPEN_REGIONS); };
const setRegionVars = (el, r) => { el.style.setProperty('--rc', REGIONS[r].color); el.style.setProperty('--wall', REGIONS[r].wall); el.style.setProperty('--region', REGIONS[r].color); };
const starText = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);

function status(text) {
  const s = $('status');
  if (s) s.textContent = text;
}

/* ---------- questions ---------- */

async function runQuestion({ tag, focus, regionColor }) {
  const L = save.learning;
  const q = pickQuestion(QUESTIONS, L.records, { chapters: unlockedChapters(), focus, tick: L.tick, recent: L.recent });
  if (!q) return null;
  const correct = await askQuestion($('question'), q, {
    tag, regionColor,
    reward: (ok) => {
      L.tick += 1;
      L.records[q.id] = recordAnswer(L.records[q.id], { correct: ok, tick: L.tick, day: dayNumber() });
      L.recent = [...L.recent, q.id].slice(-20);
      L.answered += 1;
      if (ok) { L.correct += 1; save.hints = Math.min(MAX_HINTS, save.hints + 1); }
      persist();
      updateHintButton();
      return ok ? '+1 indice' : null;
    },
  });
  return correct;
}

/* ---------- story / info dialogs ---------- */

function infoDialog({ title, tag, content, buttons }) {
  return new Promise((resolve) => {
    const dlg = $('info');
    const { body, actions } = frame(dlg, { title, tag, closable: true, onClose: () => resolve(null) });
    body.append(...[content].flat());
    for (const b of buttons || [{ text: 'Fermer', value: null, primary: true }]) {
      actions.append(h('button', { type: 'button', class: b.primary ? 'primary' : '', text: b.text, onclick: () => { dlg.onclose = null; dlg.close(); resolve(b.value); } }));
    }
    open(dlg);
    actions.querySelector('.primary')?.focus();
  });
}

async function showIntro(r) {
  if (save.introsSeen.includes(r)) return;
  save.introsSeen.push(r); persist();
  const R = REGIONS[r];
  await infoDialog({ title: R.name, tag: `Chapitre ${r} · ${R.chapter}`, content: [h('p', { class: 'story', text: R.intro }), h('p', { text: `Pousse les ${R.blocks} sur les cercles. Quand tout est en place, la sortie s’ouvre.` })], buttons: [{ text: 'C’est parti', primary: true }] });
}

/* ---------- map ---------- */

function renderMap() {
  screen = 'map';
  game = null;
  const root = screenEl();
  const next = Math.min(save.unlocked, JOURNEY_LEVELS - 1);
  const parts = [
    h('h1', { text: save.finished ? 'Expédition terminée !' : 'Ta carte d’expédition' }),
    h('p', { class: 'lede', text: 'Résous les salles dans l’ordre. Entre deux salles, un point de contrôle te pose une question de SVT. Chaque bonne réponse te donne un indice. La région « Vents et courants », en bas de la carte, est ouverte dès le départ.' }),
    h('p', {}, h('button', { type: 'button', class: 'primary continue', onclick: () => startLevel(next), text: save.unlocked === 0 ? 'Commencer l’expédition' : save.finished ? 'Rejouer la dernière salle' : `Continuer : ${REGIONS[regionOf(next)].name}, salle ${roomOf(next)}` }),
      ' ', h('span', { class: 'hint-count', text: `Indices : ${save.hints}` })),
  ];
  for (const ex of EXPEDITIONS) {
    const regions = h('div', { class: 'regions' });
    for (const r of ex.regions) {
      const R = REGIONS[r];
      const first = firstOf(r);
      const locked = !playable(first);
      const card = h('section', { class: `region${locked ? ' locked' : ''}`, 'aria-label': `Région ${r} : ${R.name}${locked ? ' (verrouillée)' : ''}` },
        h('div', { class: 'bar', 'aria-hidden': 'true' }), h('h3', { text: R.name }), h('div', { class: 'chap', text: `Ch. ${r} · ${R.chapter}` }));
      setRegionVars(card, r);
      const rooms = h('div', { class: 'rooms' });
      for (let k = 0; k < LEVELS_PER_REGION; k++) {
        const i = first + k;
        const st = save.stars[i] || 0;
        const can = playable(i);
        const current = isOpen(r) ? i === frontierFor(i) && (save.open[r] || 0) < LEVELS_PER_REGION : i === save.unlocked && !save.finished;
        rooms.append(h('button', {
          type: 'button', class: `room${current ? ' current' : ''}`, disabled: !can,
          'aria-label': `Salle ${k + 1}${st ? `, ${st} étoile${st > 1 ? 's' : ''}` : can ? '' : ', verrouillée'}`,
          onclick: () => startLevel(i),
        }, h('span', { text: String(k + 1) }), st ? h('span', { class: 'st', 'aria-hidden': 'true', text: starText(st) }) : null));
      }
      card.append(rooms);
      regions.append(card);
    }
    parts.push(h('section', { class: 'expedition' }, h('h2', { text: ex.title }), ex.open ? h('p', { class: 'nums', text: 'Ouverte dès le départ : joue-la quand tu veux.' }) : null, h('div', { class: 'rule', 'aria-hidden': 'true' }), regions));
  }
  root.replaceChildren(...parts);
}

/* ---------- puzzle ---------- */

async function startLevel(i) {
  i = Math.max(0, Math.min(i, LEVELS.length - 1));
  if (!playable(i)) i = Math.min(save.unlocked, JOURNEY_LEVELS - 1);
  const r = regionOf(i);
  await showIntro(r);
  const { board, state } = parseLevel(LEVELS[i].rows);
  game = { index: i, board, state, history: [], usedHint: false, busy: false };
  renderPuzzle();
  screenEl().focus();
}

function cellSize(board) {
  const avail = Math.min(window.innerWidth - 40, 620);
  return Math.max(24, Math.min(52, Math.floor(avail / board.w)));
}

const EXPLORER = (() => {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 32 32');
  svg.setAttribute('aria-hidden', 'true');
  const add = (tag, attrs) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); svg.append(e); };
  add('circle', { cx: 16, cy: 18, r: 11, fill: '#f6d2b0', stroke: '#111', 'stroke-width': 2 });
  add('path', { d: 'M4 14 Q16 2 28 14 Z', fill: '#e05a2b', stroke: '#111', 'stroke-width': 2 });
  add('rect', { x: 2, y: 13, width: 28, height: 3, rx: 1.5, fill: '#e05a2b', stroke: '#111', 'stroke-width': 1.5 });
  add('circle', { cx: 12, cy: 19, r: 1.8, fill: '#111' });
  add('circle', { cx: 20, cy: 19, r: 1.8, fill: '#111' });
  add('path', { d: 'M12 24 Q16 27 20 24', fill: 'none', stroke: '#111', 'stroke-width': 1.8, 'stroke-linecap': 'round' });
  return svg;
})();

function renderPuzzle() {
  screen = 'puzzle';
  const { index, board } = game;
  const r = regionOf(index);
  const R = REGIONS[r];
  const root = screenEl();
  const boardEl = h('div', { class: 'board', id: 'board', role: 'img' });
  boardEl.style.setProperty('--cs', `${cellSize(board)}px`);
  boardEl.style.gridTemplateColumns = `repeat(${board.w}, var(--cs))`;
  const wrap = h('div', { class: 'board-wrap' }, boardEl);
  setRegionVars(root, r);
  root.replaceChildren(
    h('div', { class: 'puzzle-head' },
      h('div', {}, h('div', { class: 'region-tag', text: `${R.name} · Ch. ${r}` }), h('h1', { text: `Salle ${roomOf(index)} sur ${LEVELS_PER_REGION}` })),
      h('div', { class: 'counters' }, h('span', { id: 'moves' }), h('span', { id: 'pushes' }), h('span', { text: `Objectif : ${LEVELS[index].par.moves} pas` }))),
    h('p', { class: 'goal', text: `Pousse les ${R.blocks} sur les cercles, puis rejoins la sortie. Flèches ou ZQSD pour bouger.` }),
    wrap,
    h('p', { class: 'status', id: 'status', role: 'status' }),
    h('div', { class: 'controls' },
      h('button', { type: 'button', id: 'undo', onclick: undo, text: '↶ Annuler' }),
      h('button', { type: 'button', id: 'restart', onclick: restart, text: '⟲ Recommencer' }),
      h('button', { type: 'button', id: 'hint', onclick: hint }),
      h('button', { type: 'button', id: 'earn', onclick: earnHint, text: 'Gagner un indice' }),
      h('button', { type: 'button', onclick: renderMap, text: 'Carte' })),
    h('div', { class: 'dpad', role: 'group', 'aria-label': 'Déplacements' },
      ...[['up', '↑', 'Haut'], ['left', '←', 'Gauche'], ['down', '↓', 'Bas'], ['right', '→', 'Droite']].map(([d, t, l]) =>
        h('button', { type: 'button', class: d, 'aria-label': l, text: t, onclick: () => tryMove(d) }))),
  );
  attachSwipe(wrap);
  drawBoard();
  updateHintButton();
}

function drawBoard() {
  if (!game) return;
  const { board, state } = game;
  const boardEl = $('board');
  if (!boardEl) return;
  const cells = [];
  for (let i = 0; i < board.w * board.h; i++) {
    const kind = cellAt(board, state, i);
    const el = h('div', { class: `cell ${kind}` });
    if (board.pads[i]) el.append(h('div', { class: 'pad-mark' }));
    if (kind === 'exit-open' || kind === 'exit-closed') el.append(h('div', { class: 'exit-mark' }));
    if (kind === 'block' || kind === 'block-on-pad') el.append(h('div', { class: 'block-mark' }));
    if (i === state.player) { el.classList.add('player'); el.append(h('div', { class: 'player-mark' }, EXPLORER.cloneNode(true))); }
    cells.push(el);
  }
  boardEl.replaceChildren(...cells);
  const placed = state.blocks.filter(b => board.pads[b]).length;
  boardEl.setAttribute('aria-label', `Plateau : ${placed} sur ${state.blocks.length} en place, sortie ${allOnPads(board, state.blocks) ? 'ouverte' : 'fermée'}.`);
  $('moves').textContent = `Pas : ${state.moves}`;
  $('pushes').textContent = `Poussées : ${state.pushes}`;
  $('undo').disabled = game.history.length === 0;
}

function updateHintButton() {
  const b = $('hint');
  if (!b) return;
  b.textContent = `Indice (${save.hints})`;
  b.disabled = save.hints <= 0 || !!game?.busy;
  b.title = save.hints > 0 ? 'Joue les prochains pas jusqu’à la prochaine poussée' : 'Réponds à une question pour gagner un indice';
}

function tryMove(dir) {
  if (!game || game.busy || screen !== 'puzzle') return false;
  const next = move(game.board, game.state, dir);
  if (!next) return false;
  game.history.push(game.state);
  game.state = next;
  drawBoard();
  status('');
  if (isWon(game.board, game.state)) roomSolved();
  else if (next.pushed && allOnPads(game.board, next.blocks)) { status('Tout est en place : la sortie est ouverte !'); announce('La sortie est ouverte.'); }
  return true;
}

function undo() {
  if (!game || game.busy || !game.history.length) return;
  game.state = game.history.pop();
  drawBoard();
}

function restart() {
  if (!game || game.busy) return;
  if (game.history.length) { game.history.push(game.state); game.state = game.history[0]; }
  game.history = [];
  drawBoard();
  status('Salle remise à zéro.');
}

async function hint() {
  if (!game || game.busy || save.hints <= 0) return;
  const sol = solve(game.board, game.state, { maxStates: 200000 });
  if (!sol) { status('Plus de solution depuis cette position. Annule quelques pas ou recommence.'); announce('Plus de solution depuis cette position.'); return; }
  if (sol.unknown) { status('Indice trop long à calculer d’ici : recommence la salle puis redemande.'); return; }
  const firstPush = (() => { let s = game.state; for (let k = 0; k < sol.moves.length; k++) { s = move(game.board, s, sol.moves[k]); if (s.pushed) return k; } return sol.moves.length - 1; })();
  const steps = sol.moves.slice(0, firstPush + 1);
  save.hints -= 1; persist();
  game.usedHint = true;
  game.busy = true;
  updateHintButton();
  status('Indice : regarde bien…');
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  for (const d of steps) {
    game.busy = false; tryMove(d);
    if (isWon(game.board, game.state)) return; // roomSolved has taken over
    game.busy = true;
    if (screen !== 'puzzle') break;
    await new Promise(r => setTimeout(r, reduce ? 0 : 160));
  }
  game.busy = false;
  updateHintButton();
  if (screen === 'puzzle' && !isWon(game.board, game.state)) status(`Indice joué : ${steps.length} pas.`);
}

async function earnHint() {
  if (!game || game.busy) return;
  game.busy = true;
  const r = regionOf(game.index);
  await runQuestion({ tag: 'Gagner un indice', focus: r, regionColor: REGIONS[r].color });
  game.busy = false;
  updateHintButton();
  screenEl().focus();
}

async function roomSolved() {
  const i = game.index;
  const r = regionOf(i);
  const R = REGIONS[r];
  const { moves } = game.state;
  const stars = starsFor(moves, LEVELS[i].par.moves, game.usedHint);
  const open = isOpen(r);
  const firstTime = open ? roomOf(i) > (save.open[r] || 0) : i === save.unlocked;
  save.stars[i] = Math.max(save.stars[i] || 0, stars);
  save.best[i] = Math.min(save.best[i] || Infinity, moves);
  if (firstTime) { if (open) save.open[r] = roomOf(i); else save.unlocked = Math.min(JOURNEY_LEVELS, i + 1); }
  persist();
  game.busy = true;
  announce(`Salle réussie en ${moves} pas. ${stars} étoile${stars > 1 ? 's' : ''}.`);
  const lastInRegion = roomOf(i) === LEVELS_PER_REGION;
  const lastOfAll = i === JOURNEY_LEVELS - 1;
  await infoDialog({
    title: 'Salle réussie !', tag: `${R.name} · salle ${roomOf(i)}`,
    content: [h('p', { class: 'end-stars', 'aria-label': `${stars} étoile${stars > 1 ? 's' : ''} sur 3`, text: starText(stars) }),
      h('p', { text: `${moves} pas (objectif : ${LEVELS[i].par.moves}).${game.usedHint ? ' Avec un indice, 2 étoiles au plus.' : ''}` }),
      firstTime ? h('p', { text: lastInRegion ? 'Épreuve de fin de région : trois questions avant de continuer.' : 'Point de contrôle : une question avant la salle suivante.' }) : null],
    buttons: [{ text: firstTime ? 'Au point de contrôle' : 'Continuer', primary: true }],
  });
  if (firstTime) {
    const n = lastInRegion ? 3 : 1;
    for (let k = 0; k < n; k++) await runQuestion({ tag: lastInRegion ? `Épreuve · ${k + 1} sur 3` : 'Point de contrôle', focus: r, regionColor: R.color });
    if (lastInRegion) await infoDialog({ title: `${R.name} : terminé !`, tag: `Chapitre ${r}`, content: h('p', { class: 'story', text: R.outro }), buttons: [{ text: 'Continuer', primary: true }] });
    if (lastOfAll) { save.finished = true; persist(); return renderEnding(); }
    if (open && lastInRegion) { game.busy = false; return renderMap(); }
    return startLevel(i + 1);
  }
  game.busy = false;
  renderMap();
}

function renderEnding() {
  screen = 'end';
  game = null;
  const total = Object.entries(save.stars).filter(([k]) => Number(k) < JOURNEY_LEVELS).reduce((a, [, b]) => a + b, 0);
  const L = save.learning;
  screenEl().replaceChildren(
    h('h1', { text: 'Expédition terminée !' }),
    h('p', { class: 'story', text: 'Du tube digestif jusqu’au cratère du volcan, tu as terminé le grand voyage. Bravo !' }),
    h('p', { class: 'end-stars', text: `${total} ★ sur ${JOURNEY_LEVELS * 3}` }),
    h('p', { text: `${L.answered} questions, ${L.correct} bonnes réponses.` }),
    h('p', { text: 'Tu peux rejouer les salles pour gagner plus d’étoiles, ou réviser chaque chapitre dans le Carnet.' }),
    h('p', {}, h('button', { type: 'button', class: 'primary', onclick: renderNotebook, text: 'Ouvrir le Carnet' }), ' ', h('button', { type: 'button', onclick: renderMap, text: 'Carte' })),
  );
  screenEl().focus();
}

/* ---------- notebook ---------- */

function renderNotebook() {
  screen = 'notebook';
  game = null;
  const allowed = unlockedChapters();
  const list = h('div', { class: 'chapters' });
  for (const c of Object.keys(REGIONS).map(Number)) {
    const R = REGIONS[c];
    const st = chapterStats(QUESTIONS, save.learning.records, c);
    const pct = st.total ? Math.round(100 * st.mastered / st.total) : 0;
    const row = h('section', { class: 'chapter', 'aria-label': `Chapitre ${c} : ${R.chapter}` },
      h('div', {}, h('h3', { text: `${c}. ${R.chapter}` }), h('div', { class: 'nums', text: `${st.seen} vues sur ${st.total} · ${st.mastered} maîtrisées${st.toReview ? ` · ${st.toReview} à revoir` : ''}` })),
      h('div', { class: 'meter', role: 'img', 'aria-label': `${pct} % maîtrisé` }, h('span', { style: { width: `${pct}%` } })),
      allowed.includes(c) ? h('button', { type: 'button', onclick: () => review(c), text: 'Réviser' }) : h('span', { class: 'nums', text: 'Pas encore atteint' }));
    setRegionVars(row, c);
    list.append(row);
  }
  screenEl().replaceChildren(
    h('h1', { text: 'Carnet de bord' }),
    h('p', { class: 'lede', text: 'Ce que tu as vu et ce que tu maîtrises, chapitre par chapitre. Une question est « maîtrisée » quand tu l’as réussie plusieurs fois, à des jours différents.' }),
    h('p', { text: `Questions répondues : ${save.learning.answered} · Bonnes réponses : ${save.learning.correct} · Indices : ${save.hints}` }),
    list,
    h('h2', { text: 'Recommencer à zéro' }),
    h('p', { class: 'nums', text: 'Efface toute ta progression sur cet appareil : salles, étoiles, indices et questions.' }),
    h('button', { type: 'button', class: 'danger', onclick: confirmReset, text: 'Effacer ma progression' }),
  );
  screenEl().focus();
}

async function review(chapter) {
  for (let k = 0; k < 5; k++) {
    const res = await runQuestion({ tag: `Révision · ${REGIONS[chapter].chapter} · ${k + 1} sur 5`, focus: chapter, regionColor: REGIONS[chapter].color });
    if (res === null) break;
  }
  renderNotebook();
}

async function confirmReset() {
  const v = await infoDialog({ title: 'Tout effacer ?', content: h('p', { text: 'Ta progression sera effacée de cet appareil. On ne peut pas revenir en arrière.' }),
    buttons: [{ text: 'Annuler', value: false, primary: true }, { text: 'Tout effacer', value: true }] });
  if (v !== true) return;
  save = newSave(); persist();
  renderMap();
}

/* ---------- help / about ---------- */

function showHelp() {
  infoDialog({ title: 'Comment jouer', content: [
    h('p', { text: 'Déplace l’explorateur avec les flèches du clavier ou Z Q S D (sur téléphone : glisse le doigt sur le plateau, ou utilise les flèches à l’écran).' }),
    h('p', { text: 'Tu peux pousser un bloc, jamais le tirer, et un seul à la fois. Quand tous les blocs sont sur les cercles, la sortie s’ouvre : rejoins-la.' }),
    h('p', { text: 'Coincé ? « Annuler » (touche U) revient d’un pas, « Recommencer » (touche R) remet la salle à zéro. Un indice (touche I) joue les prochains pas à ta place.' }),
    h('p', { text: 'Entre deux salles, un point de contrôle te pose une question sur le chapitre de la région. Chaque bonne réponse te donne un indice. Après une mauvaise réponse, lis l’explication : la question reviendra plus tard.' }),
    h('p', { text: 'Étoiles : 3 si tu termines en autant de pas que l’objectif ou moins, 2 jusqu’à une fois et demie l’objectif, 1 au-delà. Avec un indice, 2 étoiles au plus.' }),
  ] });
}

function showAbout() {
  infoDialog({ title: 'À propos', content: [
    h('p', { text: 'Expédition SVT a été créé pour une élève de 5e, d’après le programme de sa classe : nutrition des animaux et des végétaux, alimentation, effort physique, séismes, volcans, et la dynamique des fluides sur Terre (vents et courants).' }),
    h('p', {}, 'Il fait partie d’', h('a', { href: 'https://extracredit.games/fr/', text: 'Extra Credit' }), ', des jeux classiques avec de petites questions de révision entre deux coups.'),
    h('p', { text: 'Les questions ont été écrites avec l’aide d’une IA et vérifiées par des tests automatiques, mais pas encore relues par un professeur. Si une réponse ne correspond pas à ton cours, c’est ton professeur qui a raison.' }),
    h('p', { text: 'Sans pub, sans compte, sans cookies et aucune donnée personnelle : ta progression reste dans ton navigateur. Nous regardons seulement combien de fois les pages sont visitées, grâce aux statistiques de notre hébergeur (Cloudflare).' }),
    h('p', {}, 'Une erreur, une idée ? ', h('a', { href: 'https://github.com/NotThatKindOfDrLiz/cellitaire/issues/new/choose', text: 'Écris-nous sur GitHub' }), '. Code ouvert sous licence ', h('a', { href: 'https://creativecommons.org/licenses/by-nc-sa/4.0/deed.fr', text: 'CC BY-NC-SA 4.0' }), '.'),
  ] });
}

/* ---------- input ---------- */

const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', z: 'up', w: 'up', s: 'down', q: 'left', a: 'left', d: 'right' };
document.addEventListener('keydown', (e) => {
  if (screen !== 'puzzle' || document.querySelector('dialog[open]') || e.ctrlKey && e.key !== 'z' || e.metaKey || e.altKey) return;
  if (e.target.closest?.('input, textarea, select')) return;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if ((e.ctrlKey && key === 'z') || key === 'u' || key === 'Backspace') { e.preventDefault(); undo(); return; }
  if (key === 'r') { e.preventDefault(); restart(); return; }
  if (key === 'i' || key === 'h') { e.preventDefault(); hint(); return; }
  const dir = KEYS[key];
  if (dir) { e.preventDefault(); tryMove(dir); }
});

function attachSwipe(el) {
  let start = null;
  el.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY }; });
  el.addEventListener('pointerup', (e) => {
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    start = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    tryMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  });
}

window.addEventListener('resize', () => { if (screen === 'puzzle' && game) { $('board')?.style.setProperty('--cs', `${cellSize(game.board)}px`); } });

/* ---------- boot ---------- */

async function boot() {
  const [lv, bundle] = await Promise.all([
    fetch('content/levels.json').then(r => r.json()),
    fetch('content/bundle.json').then(r => r.json()),
  ]);
  LEVELS = lv.levels;
  QUESTIONS = bundle.questions;
  save = load(storage, LEVELS.length);
  $('nav-map').addEventListener('click', () => { if (!game?.busy) renderMap(); });
  $('nav-notebook').addEventListener('click', () => { if (!game?.busy) renderNotebook(); });
  $('nav-help').addEventListener('click', showHelp);
  $('nav-about').addEventListener('click', showAbout);
  renderMap();
  // Developer hook (used by the end-to-end tests).
  window.expeditionDev = {
    get save() { return save; }, get game() { return game; },
    solveCurrent: () => game && solve(game.board, game.state),
    play: (moves) => moves.forEach(d => tryMove(d)),
    ask: (id) => { const q = QUESTIONS.find(x => x.id === id); return q ? askQuestion($('question'), q, { tag: 'Aperçu', regionColor: REGIONS[q.chapter].color }) : null; },
    setSave: (s) => { save = { ...newSave(), ...s }; persist(); renderMap(); },
  };
}

boot().catch((err) => {
  screenEl().replaceChildren(h('p', { text: 'Le jeu n’a pas pu se charger. Recharge la page.' }));
  console.error(err);
});
