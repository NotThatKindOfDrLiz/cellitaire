// ChemSweeper app: wires the pure engine, solver, learning engine and persistence to the DOM.
import * as engine from '../engine/game.js';
import { createRng } from '../engine/rng.js';
import { deduce } from '../solver/solver.js';
import { generateLayout } from '../solver/generate.js';
import { LEARNING, FREQUENCY, COSTS } from '../learning/config.js';
import { emptyRecord, recordAnswer, recordSkip, isDue } from '../learning/scheduler.js';
import { stage, summarise } from '../learning/mastery.js';
import { selectQuestion, buildPool } from '../learning/select.js';
import { rewardFor, markRewarded, addEnergy, spendEnergy } from '../learning/rewards.js';
import { TEMPLATES } from '../learning/templates.js';
import { defaults, validate } from '../persistence/schema.js';
import { loadSaveReport, writeSave, clearSave, storageAvailable } from '../persistence/storage-browser.js';
import { exportText, importText } from '../persistence/transfer.js';
import { parseShareConfig } from '../meta/share-config.js';
import { evaluateAchievements, ACHIEVEMENTS } from '../meta/achievements.js';
import { INSTRUMENTS } from '../meta/instruments.js';
import { $, h, append, announce, setStatus, windowDialog, formatTime, dayNumber } from './dom.js';
import { renderLcd } from './sevenseg.js';
import { createBoardView } from './board-view.js';
import { askQuestion } from './question-view.js';
import { openSettings, FREQUENCY_INFO } from './settings-view.js';
import { openNotebook } from './notebook-view.js';
import { render as renderMarkup } from '../chem/notation.js';

export const APP_VERSION = '0.1.0-preview';
const BOARD_NAMES = { introductory: 'Introductory', intermediate: 'Intermediate', advanced: 'Advanced', custom: 'Custom' };
const QUESTION_DELAY_MS = 700;   // wait for a natural pause before offering a question
const NOGUESS_BUDGET_MS = 2500;

/* ---------------- State ---------------- */
let save = defaults();
let content = null;
let game = null;                 // engine state
let rng = createRng(cryptoSeed());
let timer = { running: false, last: 0, handle: null };
let probing = false;
let pendingQuestion = false;
let questionTimer = null;
let revealBatches = 0;
let recent = [];
let askedThisSession = new Set();   // item keys missed this session (for afterExplanation)
let missedThisSession = new Map();
let generating = null;           // { worker, id }
let board = null;
let shareNotice = null;
let lastHint = null;
let tileZoom = null;

function cryptoSeed() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] >>> 0;
}
const persist = () => { save.game = game; writeSave(save); };

/* ---------------- Boot ---------------- */
async function boot() {
  const report = loadSaveReport();
  save = report.data;
  applyDisplaySettings();
  try {
    content = await loadContent();
  } catch (err) {
    console.error(err);
    setStatus('The chemistry content could not be loaded. You can still play classic Minesweeper.');
    content = { modules: [], questions: [], notebook: {}, curriculum: {}, references: {}, elements: [], byKey: {} };
  }
  const share = parseShareConfig(location.search, content.modules.map(m => m.id));
  if (share.config) applyShareConfig(share.config, share.ignored);

  board = createBoardView($('board'), {
    onAction: dispatch,
    onProbe: probeTile,
    getMode: () => save.settings.input,
    isProbing: () => probing,
    isBlocked: () => Boolean(generating) || anyDialogOpen(),
  });

  if (save.game && save.game.status !== 'won' && save.game.status !== 'lost') {
    game = save.game;
    setStatus(game.status === 'playing' ? 'Welcome back — your sample is where you left it.' : 'Click any tile to start analysing the sample.');
  } else newSample();

  wireUi();
  renderAll();
  if (report.notes?.length && report.corrupt) setStatus('Your saved progress could not be read, so ChemSweeper started fresh. A copy was kept in this browser.');
  if (!storageAvailable()) setStatus('This browser is not allowing saves (private browsing?). Use Settings → Export progress to keep your work.');
  if (share.config?.mode === 'study') openStudy();
  document.addEventListener('visibilitychange', () => { syncTimer(); });
  // Developer console hooks (not used by the UI): inspect state, preview any question by id.
  window.chemsweeperDev = {
    get game() { return game; }, get save() { return save; }, dispatch, newSample,
    preview: (id) => {
      const q = content.questions.find(x => x.id === id);
      const item = q ? { key: q.id, id: q.id, objective: q.objective, topic: q.topic, module: q.module, level: q.level, type: q.type, source: 'bank', question: q }
        : buildPool(content.questions, TEMPLATES, {}).find(p => p.key === id);
      return item ? runQuestion(item, { contextLabel: `Preview: ${id}`, study: { onDone() {} } }) : `No question ${id}`;
    },
  };
}

async function loadContent() {
  const res = await fetch('content/bundle.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`content ${res.status}`);
  const b = await res.json();
  const counts = {};
  for (const q of b.questions) counts[q.module] = (counts[q.module] || 0) + 1;
  for (const t of TEMPLATES) counts[t.module] = (counts[t.module] || 0) + 1;
  const modules = b.curriculum.modules.map(m => ({ ...m, available: Boolean(counts[m.id]), count: counts[m.id] || 0 }));
  const curriculum = Object.fromEntries(b.curriculum.modules.map(m => [m.id, m]));
  const byKey = {};
  for (const q of b.questions) byKey[q.id] = q;
  for (const t of TEMPLATES) byKey[t.id] = { ...t, type: 'numeric' };
  return {
    version: b.version, modules, curriculum, questions: b.questions, notebook: b.notebook,
    references: Object.fromEntries(b.references.map(r => [r.id, r])), elements: b.elements, byKey,
  };
}

/* ---------------- Settings helpers ---------------- */
function activeModules() {
  const avail = content.modules.filter(m => m.available).map(m => m.id);
  const chosen = save.settings.modules.filter(id => avail.includes(id));
  return chosen.length ? chosen : avail;
}
function boardConfig() {
  const s = save.settings;
  return s.board === 'custom' ? { ...s.custom } : { ...engine.DIFFICULTIES[s.board] };
}
function applyDisplaySettings() {
  const s = save.settings;
  const root = document.documentElement;
  const dark = s.theme === 'dark' || (s.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  if (s.reducedMotion === 'on') root.dataset.motion = 'reduce'; else delete root.dataset.motion;
  $('timer-readout').hidden = !s.timer;
  $('tool-shield').hidden = !s.assisted;
}
function applyShareConfig(cfg, ignored) {
  const s = save.settings;
  if (cfg.modules) s.modules = cfg.modules;
  if (cfg.chemLevels) s.chemLevels = cfg.chemLevels;
  if (cfg.frequency) s.frequency = cfg.frequency;
  if (cfg.board) s.board = cfg.board;
  if (cfg.noGuess !== undefined) s.noGuess = cfg.noGuess;
  writeSave(save);
  const names = (cfg.modules || []).map(id => content.modules.find(m => m.id === id)?.title).filter(Boolean);
  shareNotice = `Settings from a shared link were applied${names.length ? `: ${names.join(', ')}` : ''}.${ignored.length ? ' Some parts of the link were not recognised and were ignored.' : ''} You can change them any time in Settings.`;
  history.replaceState(null, '', location.pathname);
}

/* ---------------- Game lifecycle ---------------- */
function newSample(cfg = boardConfig()) {
  cancelGeneration();
  const v = engine.validateConfig(cfg);
  const config = v.ok ? v.config : engine.DIFFICULTIES.introductory;
  game = engine.newGame({ ...config, seed: cryptoSeed(), noGuess: save.settings.noGuess });
  save.gameMeta = { elapsedMs: 0, questionsThisGame: 0, energyEarnedThisGame: 0 };
  revealBatches = 0; pendingQuestion = false; probing = false; lastHint = null;
  clearTimeout(questionTimer);
  board?.clearHint();
  persist();
  renderAll();
  setStatus(shareNotice || 'New sample ready. Click any tile to start analysing it.');
  shareNotice = null;
}

function cancelGeneration() {
  if (generating) { generating.worker.terminate(); generating = null; $('board-overlay').hidden = true; }
}

/** Generate the layout around the first click. No-guess uses a worker (cancellable, never blocks the UI). */
function startWithFirstClick(index) {
  const params = { width: game.width, height: game.height, hazards: game.hazardCount, firstIndex: index, seed: game.seed, noGuess: game.noGuess };
  if (!game.noGuess) {
    const r = generateLayout({ ...params, now: () => performance.now() });
    finishLayout(r, index);
    return;
  }
  $('overlay-text').textContent = 'Preparing a no-guess sample…';
  $('board-overlay').hidden = false;
  let worker;
  try { worker = new Worker(new URL('../solver/worker.js', import.meta.url), { type: 'module' }); }
  catch {
    const r = generateLayout({ ...params, timeBudgetMs: NOGUESS_BUDGET_MS, now: () => performance.now() });
    $('board-overlay').hidden = true;
    finishLayout(r, index);
    return;
  }
  const id = cryptoSeed();
  generating = { worker, id };
  worker.onmessage = ({ data }) => {
    if (!generating || data.id !== id) return;
    worker.terminate(); generating = null; $('board-overlay').hidden = true;
    finishLayout(data.result, index);
  };
  worker.onerror = () => { worker.terminate(); generating = null; $('board-overlay').hidden = true; noGuessFailed(index); };
  worker.postMessage({ id, params: { ...params, timeBudgetMs: NOGUESS_BUDGET_MS } });
}

function finishLayout(result, index) {
  if (!result?.ok) { noGuessFailed(index); return; }
  game = engine.applyLayout(game, { hazards: result.hazards, firstIndex: index, verified: result.verified });
  dispatch({ type: 'reveal', index });
  if (game.noGuess && game.verified) setStatus('Verified no-guess sample: every tile can be worked out by logic.');
}

function noGuessFailed(index) {
  const d = $('info');
  const { body, actions } = windowDialog(d, { title: 'No-guess sample not ready', titleId: 'info-title' });
  body.append(h('p', { text: 'ChemSweeper could not prove a no-guess layout for this board in time. It will never label an unproven board as no-guess.' }));
  actions.append(
    h('button', { type: 'button', text: 'Try again', class: 'primary', onclick: () => { d.close(); game = { ...game, seed: cryptoSeed() }; startWithFirstClick(index); } }),
    h('button', { type: 'button', text: 'Play a classic board instead', onclick: () => { d.close(); game = { ...game, noGuess: false, seed: cryptoSeed() }; startWithFirstClick(index); } }),
    h('button', { type: 'button', text: 'Smaller board', onclick: () => { d.close(); save.settings.board = 'introductory'; newSample(); } }),
  );
  d.showModal();
}

/* ---------------- Dispatch ---------------- */
function dispatch(action) {
  if (!game || generating) return;
  if (game.status === 'ready' && action.type === 'reveal' && !game.hazards) { startWithFirstClick(action.index); return; }
  if (game.status === 'ready' && action.type === 'chord') return;
  const before = game;
  const { state, events } = engine.reduce(game, action);
  game = state;
  if (game !== before && before.status !== 'playing' && game.status === 'playing') syncTimer();
  board.clearHint(); lastHint = null;
  let revealedCount = 0;
  for (const ev of events) {
    if (ev.type === 'revealed') revealedCount += ev.indices.length;
    if (ev.type === 'shielded') { setStatus('The Containment Shield absorbed that hazard. The tile is now marked.'); announce('Shield used. Hazard contained and marked.'); }
    if (ev.type === 'noop' && ev.reason && action.type === 'chord') setStatus(ev.reason);
  }
  if (revealedCount) {
    announce(revealedCount === 1 ? describeTile(action.index) : `${revealedCount} tiles revealed.`);
    revealBatches++;
    maybeOfferQuestion();
  } else if (action.type === 'flag') {
    const on = events.find(e => e.type === 'flagged')?.on;
    if (on !== undefined) announce(on ? 'Marked as a hazard.' : 'Marker removed.');
  }
  // Any board action postpones a pending question offer (don't interrupt rapid play).
  if (pendingQuestion) scheduleQuestionOpen();
  if (game.status === 'won' || game.status === 'lost') endGame();
  persist();
  renderAll();
}

function describeTile(i) {
  const cell = engine.playerView(game).cells[i];
  if (!cell || cell.state !== 'revealed') return 'Revealed.';
  return cell.count ? `${cell.count} adjacent hazard${cell.count === 1 ? '' : 's'}.` : 'Clear.';
}

/* ---------------- Timer ---------------- */
function timerShouldRun() {
  return save.settings.timer !== undefined && game?.status === 'playing' && !document.hidden && !anyDialogOpen() && $('study-area').hidden && !generating;
}
function syncTimer() {
  const run = timerShouldRun();
  if (run && !timer.running) {
    timer.running = true; timer.last = performance.now();
    timer.handle = setInterval(tick, 250);
  } else if (!run && timer.running) {
    tick(); timer.running = false; clearInterval(timer.handle);
  }
}
function tick() {
  if (!timer.running) return;
  const now = performance.now();
  save.gameMeta.elapsedMs += now - timer.last;
  timer.last = now;
  renderLcd($('timer-lcd'), Math.floor(save.gameMeta.elapsedMs / 1000), 3);
  $('timer-text').textContent = `${Math.floor(save.gameMeta.elapsedMs / 1000)} seconds`;
}
const anyDialogOpen = () => Boolean(document.querySelector('dialog[open]'));
new MutationObserver(() => syncTimer()).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });

/* ---------------- Questions ---------------- */
function questionPool({ keys = null, modules = activeModules(), levels = save.settings.chemLevels } = {}) {
  const pool = buildPool(content.questions, TEMPLATES, { modules, levels });
  return keys ? pool.filter(p => keys.includes(p.key)) : pool;
}

function maybeOfferQuestion() {
  const f = FREQUENCY[save.settings.frequency];
  if (!f || game.status !== 'playing') return;
  if (revealBatches % f.everyRevealBatches !== 0) return;
  pendingQuestion = true;
  scheduleQuestionOpen();
}
function scheduleQuestionOpen() {
  clearTimeout(questionTimer);
  questionTimer = setTimeout(() => {
    if (!pendingQuestion || game.status !== 'playing' || anyDialogOpen() || generating) return;
    pendingQuestion = false;
    renderTools();
    askNext({ contextLabel: 'Lab question' });
  }, QUESTION_DELAY_MS);
  renderTools();
}

function materialise(item) {
  if (item.source === 'template') return item.template.generate(rng);
  return item.question;
}

/** Ask one question from the pool. Returns { outcome, correct } or null if the pool is empty. */
async function askNext({ contextLabel, pool = questionPool(), study = null } = {}) {
  if (!pool.length) {
    setStatus('No questions match your chosen topics and difficulty. Change them in Settings.');
    return null;
  }
  const item = selectQuestion({ pool, records: save.learning.records, tick: save.learning.tick, recent, rng });
  if (!item) return null;
  return runQuestion(item, { contextLabel, study });
}

async function runQuestion(item, { contextLabel, study }) {
  const q = materialise(item);
  const key = item.key;
  recent = [...recent.slice(-(LEARNING.recentWindow - 1)), key];
  const moduleTitle = content.modules.find(m => m.id === q.module)?.title || q.module;
  const prev = save.learning.records[key] || emptyRecord();
  const tickNow = save.learning.tick + 1;
  const afterExplanation = missedThisSession.has(key) && tickNow - missedThisSession.get(key) <= LEARNING.intervals[0] + 1;
  let resultInfo = null;
  const outcome = await askQuestion($('question'), {
    question: q, moduleTitle, rng, appVersion: APP_VERSION, contextLabel,
    onOpenPeriodicTable: () => showNotebook('periodic'),
    onResult: (checked) => {
      save.learning.tick = tickNow;
      const rec = recordAnswer(prev, { correct: checked.correct, tick: tickNow, day: dayNumber(), afterExplanation });
      const reward = rewardFor({ question: q, prevRec: prev, correct: checked.correct, tick: tickNow, afterExplanation, balance: save.learning.energy });
      let finalRec = rec;
      if (reward.kJ > 0) {
        finalRec = markRewarded(rec, tickNow);
        save.learning.energy = addEnergy(save.learning.energy, reward.kJ);
        save.gameMeta.energyEarnedThisGame += reward.kJ;
        flashEnergy();
      }
      save.learning.records[key] = finalRec;
      save.learning.answered++;
      if (checked.correct) save.learning.correct++;
      if (!checked.correct) missedThisSession.set(key, tickNow); else missedThisSession.delete(key);
      if (!study) save.gameMeta.questionsThisGame++;
      const notes = awardAchievements({});
      persist();
      renderTools();
      resultInfo = { correct: checked.correct, objective: q.objective, module: q.module, kJ: reward.kJ };
      const rewardText = reward.kJ > 0 ? `+${reward.kJ} kJ energy. ${reward.reason}` : (checked.correct ? reward.reason : 'No energy lost — wrong answers never cost you anything. This one will come back later.');
      return { rewardText, extraNotes: notes };
    },
  });
  if (outcome.outcome === 'skipped') {
    save.learning.tick += 1;
    save.learning.records[key] = recordSkip(save.learning.records[key] || emptyRecord(), { tick: save.learning.tick });
    persist();
    if (!study) setStatus('Question skipped — no penalty. It will come back later.');
  }
  if (study) study.onDone(item, outcome, resultInfo);
  renderTools();
  if (!study && $('study-area').hidden) board.focusTile();
  return outcome;
}

function awardAchievements({ lastGame = null, lastSession = null }) {
  const ids = evaluateAchievements({ records: save.learning.records, questionsByKey: content.byKey, earned: save.achievements, lastGame, lastSession });
  const notes = [];
  for (const id of ids) {
    save.achievements[id] = dayNumber();
    const a = ACHIEVEMENTS.find(x => x.id === id);
    notes.push(`★ Achievement: ${a.title} — ${a.description}`);
  }
  return notes;
}

function flashEnergy() {
  const e = $('energy');
  e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash');
}

/* ---------------- Instruments ---------------- */
function canAfford(kind) { return save.learning.energy >= COSTS[kind]; }
function charge(kind) {
  const r = spendEnergy(save.learning.energy, COSTS[kind]);
  if (r.ok) save.learning.energy = r.balance;
  return r.ok;
}

function firstUseExplain(kind) {
  const flag = `instrument:${kind}`;
  if (save.discoveries[flag]) return false;
  save.discoveries[flag] = true;
  persist();
  const ins = INSTRUMENTS[kind];
  const d = $('info');
  const { body, actions } = windowDialog(d, { title: `New instrument: ${ins.name}`, titleId: 'info-title' });
  body.append(h('p', {}, h('b', { text: 'In the game: ' }), ins.game), h('p', {}, h('b', { text: 'In a real lab: ' }), ins.real),
    h('p', { class: 'fine', text: `Cost: ${COSTS[kind]} kJ. Using any instrument marks this sample as assisted.` }));
  actions.append(h('button', { type: 'button', class: 'primary', text: 'Got it', onclick: () => d.close() }));
  d.showModal();
  return true;
}

function useSpectrometer() {
  if (game.status !== 'playing') { setStatus('Start the sample first — reveal a tile.'); return; }
  if (firstUseExplain('spectrometer')) return;
  if (!canAfford('spectrometer')) { setStatus(`The Spectrometer needs ${COSTS.spectrometer} kJ. Answer a Lab question to earn energy.`); return; }
  const view = engine.playerView(game);
  const pickReason = (res) => res.reasons.find(r => r.verdict === 'safe' && view.cells[r.index].state === 'hidden')
    || res.reasons.find(r => r.verdict === 'hazard' && view.cells[r.index].state === 'hidden');
  // First reason without trusting the player's markers (always correct). If that finds nothing,
  // try again assuming the markers are right, and say so.
  let reason = pickReason(deduce(view, { totalHazards: game.hazardCount }));
  if (!reason) {
    const trusted = pickReason(deduce(view, { totalHazards: game.hazardCount, trustFlags: true }));
    if (trusted) {
      charge('spectrometer');
      game = engine.reduce(game, { type: 'assist', kind: 'probe', index: trusted.index }).state; // marks the sample as assisted
      board.setHint(trusted.index, trusted.from || []);
      const msg = `If your hazard markers are right: ${trusted.text}`;
      setStatus(`Spectrometer analysis: ${msg}`); announce(`Spectrometer: ${msg}`);
      persist(); renderTools();
      return;
    }
    setStatus('Spectrometer analysis: nothing can be proven from the current clues. No energy used. (On a classic board you may need to guess.)');
    announce('Spectrometer found no certain deduction. No energy used.');
    return;
  }
  charge('spectrometer');
  const action = reason.verdict === 'safe' ? { type: 'assist', kind: 'reveal-safe', index: reason.index } : { type: 'flag', index: reason.index };
  if (reason.verdict === 'hazard') game = engine.reduce(game, { type: 'assist', kind: 'probe', index: reason.index }).state;
  dispatch(action);
  board.setHint(reason.index, reason.from || []);
  lastHint = reason;
  setStatus(`Spectrometer analysis: ${reason.text}`);
  announce(`Spectrometer: ${reason.text}`);
  persist(); renderTools();
}

function toggleProbe() {
  if (game.status !== 'playing') { setStatus('Start the sample first — reveal a tile.'); return; }
  if (firstUseExplain('probe')) return;
  if (!probing && !canAfford('probe')) { setStatus(`The Probe needs ${COSTS.probe} kJ. Answer a Lab question to earn energy.`); return; }
  probing = !probing;
  setStatus(probing ? 'Probe ready: choose a hidden tile to test. Press the Probe button again to cancel.' : 'Probe cancelled.');
  renderTools();
}

function probeTile(index) {
  probing = false;
  const cell = engine.playerView(game).cells[index];
  if (!cell || cell.state !== 'hidden') { setStatus('The Probe only works on hidden, unmarked tiles.'); renderTools(); return; }
  charge('probe');
  const { state, events } = engine.reduce(game, { type: 'assist', kind: 'probe', index });
  game = state;
  const ev = events.find(e => e.type === 'probe');
  if (ev?.hazard) { game = engine.reduce(game, { type: 'flag', index }).state; setStatus('Probe result: that tile is a hazard. It has been marked.'); announce('Probe: hazard. Marked.'); }
  else { board.tileEl(index)?.classList.add('probed-safe'); setStatus('Probe result: that tile is safe.'); announce('Probe: safe.'); }
  persist(); renderAll();
}

function armShield() {
  if (game.status !== 'playing') { setStatus('Start the sample first — reveal a tile.'); return; }
  if (game.shieldArmed) { setStatus('The shield is already armed.'); return; }
  if (firstUseExplain('shield')) return;
  if (!canAfford('shield')) { setStatus(`The Shield needs ${COSTS.shield} kJ.`); return; }
  charge('shield');
  game = engine.reduce(game, { type: 'assist', kind: 'shield' }).state;
  setStatus('Containment Shield armed: it will absorb one hazard.');
  persist(); renderAll();
}

/* ---------------- End of game ---------------- */
function endGame() {
  clearTimeout(questionTimer); pendingQuestion = false; probing = false;
  syncTimer();
  const won = game.status === 'won';
  const diff = save.settings.board;
  if (won) {
    const bucket = save.stats.gamesWon[diff] ||= { assisted: 0, unassisted: 0 };
    bucket[game.assisted ? 'assisted' : 'unassisted']++;
    if (!game.assisted && diff !== 'custom') {
      const best = save.stats.bestTimes[diff];
      if (!best || save.gameMeta.elapsedMs < best) save.stats.bestTimes[diff] = Math.round(save.gameMeta.elapsedMs);
    }
  } else save.stats.gamesLost++;
  const specimen = won ? collectSpecimen() : null;
  const notes = awardAchievements({ lastGame: { won, verified: game.verified, assisted: game.assisted, difficulty: diff } });
  persist();
  setTimeout(() => showResult(won, specimen, notes), won ? 350 : 650);
}

function collectSpecimen() {
  const pool = content.elements.filter(e => e.z <= 56 && !save.discoveries[e.symbol]);
  const pick = (pool.length ? pool : content.elements.filter(e => !save.discoveries[e.symbol]))[0];
  if (!pick) return null;
  save.discoveries[pick.symbol] = true;
  return pick;
}

function showResult(won, specimen, notes) {
  const d = $('result');
  const { body, actions } = windowDialog(d, { title: won ? 'Analysis complete' : 'Experiment terminated', titleId: 'result-title' });
  const m = save.gameMeta;
  body.append(h('p', { text: won
    ? `You identified every safe region of the sample${game.assisted ? ' with help from your instruments' : ' without any instruments'}.`
    : 'A hazard was revealed, so this run stopped. Your chemistry progress and energy are all kept.' }));
  body.append(h('dl', { class: 'result-stats' },
    [['Board', `${BOARD_NAMES[save.settings.board]} (${game.width}×${game.height}, ${game.hazardCount} hazards)`],
      ['Sample type', game.noGuess && game.verified ? 'Verified no-guess' : 'Classic'],
      ['Result', won ? (game.assisted ? 'Assisted completion' : 'Unassisted completion') : 'Not completed'],
      save.settings.timer ? ['Time', formatTime(m.elapsedMs)] : null,
      ['Chemistry questions answered', String(m.questionsThisGame)],
      ['Energy earned', `${m.energyEarnedThisGame} kJ`],
    ].filter(Boolean).flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })])));
  if (specimen) body.append(h('p', {}, `New specimen for your collection: `, h('b', { text: `${specimen.name} (${specimen.symbol})` }), ' — find it in the Lab Notebook’s periodic table.'));
  notes.forEach(n => body.append(h('p', { class: 'unlock', text: n })));
  const due = dueItems();
  append(actions, [
    due.length ? h('button', { type: 'button', text: `Review ${Math.min(10, due.length)} questions`, onclick: () => { d.close(); openStudy({ keys: due.slice(0, 10).map(x => x.key) }); } }) : null,
    h('button', { type: 'button', text: 'Lab Notebook', onclick: () => { d.close(); showNotebook(); } }),
    won ? null : h('button', { type: 'button', text: 'Retry this sample', onclick: () => { d.close(); restartSample(); } }),
    h('button', { type: 'button', class: 'primary', text: 'New sample', onclick: () => { d.close(); newSample(); } }),
  ]);
  d.showModal();
}

function restartSample() {
  game = engine.reduce(game, { type: 'restart' }).state;
  save.gameMeta = { elapsedMs: 0, questionsThisGame: 0, energyEarnedThisGame: 0 };
  revealBatches = 0;
  persist(); renderAll();
  setStatus('Same sample, fresh start. (The layout is the same as before.)');
}

/* ---------------- Review / notebook ---------------- */
function dueItems() {
  const tick = save.learning.tick;
  const out = [];
  for (const [key, rec] of Object.entries(save.learning.records)) {
    const q = content.byKey[key];
    if (!q || !rec.seen) continue;
    const st = stage(rec, tick);
    if (st === 'needs-review' || isDue(rec, tick)) {
      out.push({ key, stage: st, title: plainPrompt(q), module: q.module, moduleTitle: content.modules.find(m => m.id === q.module)?.title || q.module });
    }
  }
  return out.sort((a, b) => (a.stage === 'needs-review' ? -1 : 0) - (b.stage === 'needs-review' ? -1 : 0));
}
function plainPrompt(q) {
  const text = q.prompt || q.id;
  const plain = String(text).replace(/\[\[|\]\]/g, '').replace(/[\^_]\{([^}]*)\}/g, '$1');
  return plain.length > 90 ? plain.slice(0, 87) + '…' : plain;
}

function curriculumForSummary() {
  return {
    modules: content.modules.map(m => ({
      id: m.id, title: m.title,
      topics: (content.curriculum[m.id]?.topics || []).map(t => ({ id: t.id, title: t.title, objectives: (t.objectives || []).map(o => ({ id: o.id, title: o.text })) })),
    })),
  };
}
function showNotebook(startTab, startModule) {
  const items = [...content.questions, ...TEMPLATES.map(t => ({ ...t, key: t.id }))];
  openNotebook($('notebook'), {
    content, save, startTab, startModule,
    summary: summarise(save.learning.records, curriculumForSummary(), items, { tick: save.learning.tick }),
    dueItems: dueItems(),
    onPractise: (keys) => openStudy({ keys }),
  });
}

/* ---------------- Study mode (Lab Review) ---------------- */
function openStudy(preset = {}) {
  cancelGeneration();
  $('game-area').hidden = true;
  const area = $('study-area');
  area.hidden = false;
  syncTimer();
  const mods = content.modules.filter(m => m.available);
  const chosen = new Set(preset.modules || activeModules());
  const levels = new Set(save.settings.chemLevels);
  let count = preset.keys ? preset.keys.length : 10;
  let priority = preset.keys ? 'keys' : 'mixed';

  const back = () => { area.hidden = true; $('game-area').hidden = false; syncTimer(); board.focusTile(); };
  const setup = () => {
    area.replaceChildren(); append(area, [
      h('h2', { id: 'study-title', text: 'Lab Review — study without a board' }),
      preset.keys ? h('p', { text: `Reviewing ${preset.keys.length} question${preset.keys.length === 1 ? '' : 's'} that are due.` }) : h('div', {},
        h('fieldset', {}, h('legend', { text: 'Chapters' }), h('div', { class: 'field-row' }, mods.map(m => h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: chosen.has(m.id), onchange: (e) => { e.target.checked ? chosen.add(m.id) : chosen.delete(m.id); } }), m.title)))),
        h('fieldset', {}, h('legend', { text: 'Difficulty' }), h('div', { class: 'field-row' }, [1, 2, 3, 4].map(n => h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: levels.has(n), onchange: (e) => { e.target.checked ? levels.add(n) : levels.delete(n); } }), ['Recall', 'Understanding', 'Application', 'Analysis'][n - 1])))),
        h('fieldset', {}, h('legend', { text: 'Session' }), h('div', { class: 'field-row' },
          h('label', {}, 'Questions ', h('select', { onchange: (e) => { count = Number(e.target.value); } }, [5, 10, 20, 30].map(n => h('option', { value: String(n), selected: n === count, text: String(n) })))),
          h('label', {}, 'Focus ', h('select', { onchange: (e) => { priority = e.target.value; } },
            h('option', { value: 'mixed', text: 'Mixed practice' }), h('option', { value: 'due', text: 'Due for review first' }), h('option', { value: 'weak', text: 'My weakest topics' })))))),
      h('div', { class: 'field-row' },
        h('button', { type: 'button', text: 'Back to the game', onclick: back }),
        h('button', { type: 'button', class: 'primary', text: 'Start session', onclick: () => run() })),
    ]);
    area.querySelector('h2').focus?.();
  };

  async function run() {
    const modules = [...chosen];
    if (!preset.keys && (!modules.length || !levels.size)) { setStatus('Choose at least one chapter and one difficulty.'); return; }
    let pool = preset.keys ? questionPool({ keys: preset.keys, modules: mods.map(m => m.id), levels: [1, 2, 3, 4] }) : questionPool({ modules, levels: [...levels] });
    if (priority === 'due') { const due = new Set(dueItems().map(d => d.key)); const duePool = pool.filter(p => due.has(p.key)); if (duePool.length) pool = duePool; }
    if (priority === 'weak') pool = weakest(pool);
    const results = [];
    const session = { onDone: (item, outcome, info) => results.push({ item, outcome, info }) };
    area.replaceChildren(h('h2', { id: 'study-title', text: 'Lab Review in progress' }), h('p', { id: 'study-progress', 'aria-live': 'polite' }));
    for (let i = 0; i < count; i++) {
      if (!pool.length) break;
      $('study-progress').textContent = `Question ${i + 1} of ${count}`;
      const r = await askNext({ contextLabel: `Lab Review · ${i + 1} of ${count}`, pool, study: session });
      if (!r) break;
      if (preset.keys) pool = pool.filter(p => !results.some(x => x.item.key === p.key));
      if (r.outcome === 'skipped' && results.filter(x => x.outcome.outcome === 'skipped').length >= 3 && i < count - 1) {
        // Three skips: offer to stop rather than pushing on.
        if (!confirmStop()) break;
      }
    }
    summary(results, modules);
  }

  function confirmStop() { return true; }

  function weakest(pool) {
    const items = [...content.questions, ...TEMPLATES.map(t => ({ ...t, key: t.id }))];
    const sum = summarise(save.learning.records, curriculumForSummary(), items, { tick: save.learning.tick });
    const topicScores = [];
    for (const [mid, m] of Object.entries(sum.modules)) for (const [tid, t] of Object.entries(m.topics)) if (t.total) topicScores.push({ mid, tid, score: t.mastery });
    topicScores.sort((a, b) => a.score - b.score);
    const weakTopics = new Set(topicScores.slice(0, 4).map(t => `${t.mid}/${t.tid}`));
    const weak = pool.filter(p => weakTopics.has(`${p.module}/${p.topic}`));
    return weak.length ? weak : pool;
  }

  function summary(results, modules) {
    const answered = results.filter(r => r.outcome.outcome === 'answered');
    const right = answered.filter(r => r.info?.correct);
    const missed = answered.filter(r => !r.info?.correct);
    const kJ = answered.reduce((s, r) => s + (r.info?.kJ || 0), 0);
    const notes = awardAchievements({ lastSession: { answered: answered.length, modules: new Set(answered.map(r => r.info.module)).size } });
    persist(); renderTools();
    const objTitle = (id) => {
      for (const m of Object.values(content.curriculum)) for (const t of m.topics || []) for (const o of t.objectives || []) if (o.id === id) return o.text;
      return id;
    };
    const missedObjectives = [...new Set(missed.map(r => r.info.objective))];
    area.replaceChildren(); append(area, [
      h('h2', { id: 'study-title', tabindex: '-1', text: 'Session summary' }),
      h('p', { text: `You answered ${answered.length} question${answered.length === 1 ? '' : 's'}${results.length > answered.length ? ` and skipped ${results.length - answered.length}` : ''}, and earned ${kJ} kJ.` }),
      missedObjectives.length
        ? h('div', {}, h('h3', { text: 'Worth practising next' }), h('ul', {}, missedObjectives.map(o => h('li', {}, renderMarkup(objTitle(o))))),
          h('p', { class: 'fine', text: 'These will come back in future questions so you can check they have stuck.' }))
        : answered.length ? h('p', { text: 'Everything you answered was correct. These questions will come back later to check they stick.' }) : null,
      right.length ? h('p', { class: 'fine', text: `Correct this session: ${right.length}.` }) : null,
      ...notes.map(n => h('p', { class: 'unlock', text: n })),
      h('div', { class: 'field-row' },
        h('button', { type: 'button', text: 'Another session', onclick: () => { preset = {}; setup(); } }),
        h('button', { type: 'button', class: 'primary', text: 'Back to the game', onclick: back })),
    ]);
    area.querySelector('h2').focus();
    void modules;
  }

  if (preset.keys) run(); else setup();
}

/* ---------------- Settings, import/export ---------------- */
function showSettings() {
  const settings = structuredClone(save.settings);
  if (!settings.modules.length) settings.modules = content.modules.filter(m => m.available).map(m => m.id);
  openSettings($('settings'), {
    settings, modules: content.modules, storageOk: storageAvailable(),
    onSave: (s) => {
      const all = content.modules.filter(m => m.available).map(m => m.id);
      if (s.modules.length === all.length) s.modules = [];
      const boardChanged = s.noGuess !== save.settings.noGuess;
      const { data } = validate({ ...save, settings: s });
      save.settings = data.settings;
      applyDisplaySettings();
      persist(); renderAll();
      setStatus(boardChanged && game.status === 'ready' ? 'Settings saved. The next sample uses your new options.' : 'Settings saved.');
      if (boardChanged && game.status === 'ready') newSample();
    },
    onExport: exportProgress,
    onImport: importProgress,
    onReset: resetProgress,
  });
}

function exportProgress() {
  const text = exportText({ ...save, game }, { appVersion: APP_VERSION, now: new Date().toISOString() });
  const blob = new Blob([text], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `chemsweeper-progress-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  setStatus('Progress exported. Keep the file somewhere safe; import it on another device to continue there.');
}

function importProgress() {
  const input = h('input', { type: 'file', accept: '.json,application/json' });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) { setStatus('That file is too large to be a ChemSweeper progress file.'); return; }
    const result = importText(await file.text());
    if (!result.ok) { setStatus(`Import failed: ${result.notes?.[0] || 'the file is not a ChemSweeper progress file.'}`); return; }
    save = result.data;
    game = save.game && save.game.status !== 'won' && save.game.status !== 'lost' ? save.game : null;
    if (!game) newSample();
    applyDisplaySettings();
    persist(); renderAll();
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    setStatus(`Progress imported.${result.notes?.length ? ' Some parts could not be used and were skipped.' : ''}`);
  });
  input.click();
}

function resetProgress() {
  const d = $('info');
  const { body, actions } = windowDialog(d, { title: 'Delete all progress?', titleId: 'info-title' });
  body.append(h('p', { text: 'This permanently deletes your question history, mastery, energy, achievements, specimens, settings and current sample from this browser. It cannot be undone. Export a copy first if you might want it later.' }));
  actions.append(
    h('button', { type: 'button', text: 'Cancel', onclick: () => d.close() }),
    h('button', { type: 'button', class: 'primary', text: 'Delete everything', onclick: () => {
      clearSave(); save = defaults(); recent = []; missedThisSession.clear();
      d.close(); document.querySelectorAll('dialog[open]').forEach(x => x.close());
      applyDisplaySettings(); newSample(); setStatus('All progress deleted.');
    } }),
  );
  d.showModal();
}

/* ---------------- New sample dialog, help, about ---------------- */
function showNewDialog() {
  const d = $('new-dialog');
  const { body, actions } = windowDialog(d, { title: 'New sample', titleId: 'new-title' });
  let choice = save.settings.board;
  const custom = { ...save.settings.custom };
  const err = h('p', { class: 'fine', role: 'alert' });
  const cards = h('div', { class: 'radio-cards' }, ['introductory', 'intermediate', 'advanced', 'custom'].map(k => {
    const cfg = engine.DIFFICULTIES[k];
    return h('label', {}, h('input', { type: 'radio', name: 'board', value: k, checked: choice === k, onchange: () => { choice = k; customBox.hidden = k !== 'custom'; } }),
      h('span', {}, h('b', { text: BOARD_NAMES[k] }), h('small', { text: cfg ? `${cfg.width} × ${cfg.height}, ${cfg.hazards} hazards` : 'Choose your own size' })));
  }));
  const num = (label, key, min, max) => h('label', {}, `${label} `, h('input', { type: 'number', min: String(min), max: String(max), value: String(custom[key]), oninput: (e) => { custom[key] = Number(e.target.value); } }));
  const customBox = h('div', { class: 'field-row', hidden: choice !== 'custom' }, num('Width', 'width', 5, 30), num('Height', 'height', 5, 24), num('Hazards', 'hazards', 1, 711));
  const ng = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: save.settings.noGuess, onchange: (e) => { save.settings.noGuess = e.target.checked; } }), 'No-guess sample (solvable by logic alone)');
  body.append(cards, customBox, ng, err);
  actions.append(
    h('button', { type: 'button', text: 'Cancel', onclick: () => d.close() }),
    h('button', { type: 'button', class: 'primary', text: 'Start', onclick: () => {
      let cfg = engine.DIFFICULTIES[choice];
      if (choice === 'custom') {
        const v = engine.validateConfig(custom);
        if (!v.ok) { err.textContent = v.error; return; }
        cfg = v.config; save.settings.custom = { ...cfg };
      }
      save.settings.board = choice;
      d.close(); newSample(cfg);
    } }),
  );
  d.showModal();
}

function showHelp() {
  const d = $('help');
  const { body, actions } = windowDialog(d, { title: 'How to play', titleId: 'help-title', paper: true });
  const p = (t) => h('p', {}, t);
  body.append(
    h('h3', { text: 'The sample' }),
    p('Somewhere under the tiles are hidden hazards. Reveal every safe tile to complete the analysis. Your first click is always safe and opens an area.'),
    p('A number tells you how many of the 8 touching tiles hide a hazard. Use the numbers to work out which tiles are safe.'),
    h('h3', { text: 'Controls' }),
    h('ul', {},
      h('li', { text: 'Mouse: left-click reveals, right-click marks a hazard. Click a number whose hazards are all marked to clear the rest of its neighbours.' }),
      h('li', { text: 'Touch: tap reveals, long-press marks. Use the “Tap: reveal / mark” button to swap them. Drag to scroll big boards; +/− change tile size.' }),
      h('li', { text: 'Keyboard: Tab to the board, arrow keys to move, Enter or Space to reveal, F to mark, C to clear around a number.' })),
    h('h3', { text: 'Chemistry and energy' }),
    p('Now and then a Lab question appears at a natural pause. Correct answers earn energy (kJ). Wrong answers and skips never cost you anything — missed questions come back later so you can check you’ve got them. You can also press “Lab question” any time.'),
    p('Spend energy on instruments: the Spectrometer proves one tile safe (and explains why), and the Probe tests a tile you choose. Using instruments marks a sample as assisted.'),
    h('h3', { text: 'No-guess samples' }),
    p('With no-guess on, every sample is checked by a solver before you play, so it can be finished by logic alone — no coin-flips needed.'),
    h('h3', { text: 'Study without a board' }),
    p('Choose Study for a focused Lab Review session. The Lab Notebook has every chapter, the periodic table and your progress — all free to read, always.'),
  );
  actions.append(h('button', { type: 'button', class: 'primary', text: 'Close', onclick: () => d.close() }));
  d.showModal();
}

function showAbout() {
  const d = $('about');
  const { body, actions } = windowDialog(d, { title: 'About ChemSweeper', titleId: 'about-title', paper: true });
  body.append(
    h('p', { text: 'A mom made Cellitaire for her daughter, who was studying cell biology, and then got asked for more. ChemSweeper is the next one: Minesweeper with a little chemistry, for students in Grade 10 chemistry.' }),
    h('h3', { text: 'Our promises' }),
    h('ul', {},
      h('li', {}, h('b', { text: 'No ads. ' }), 'Not now, not ever.'),
      h('li', {}, h('b', { text: 'No paywall and no accounts. ' }), 'Everything is free.'),
      h('li', {}, h('b', { text: 'No data collected. ' }), 'No analytics, trackers or cookies. Your progress is saved only in this browser, and you can export or delete it in Settings.')),
    h('h3', { text: 'About the chemistry' }),
    h('p', { text: 'The questions and notes were written with AI assistance and checked by automated tests (formulas, equations and calculations). They have not yet been reviewed by a chemistry teacher, so if something disagrees with your teacher or textbook, go with them — and please report it using the link under any question.' }),
    h('p', { text: 'The course outline is a proposed Grade 10 (MYP / pre-IB level) sequence. ChemSweeper is an independent educational resource. It is not affiliated with or endorsed by the International Baccalaureate Organization or Microsoft.' }),
    h('p', { text: 'Hazards, energy and instruments in the game are fictional — they are not how real chemicals or lab equipment behave.' }),
    h('h3', { text: 'Open source' }),
    h('p', {}, 'Free to share and remix for non-commercial use under ', h('a', { href: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', target: '_blank', rel: 'noopener', text: 'CC BY-NC-SA 4.0' }),
      '. Source code and bug reports: ', h('a', { href: 'https://github.com/NotThatKindOfDrLiz/cellitaire', target: '_blank', rel: 'noopener', text: 'GitHub' }),
      '. Periodic table data from PubChem (NIH). References to OpenStax Chemistry 2e (CC BY 4.0).'),
    h('p', { class: 'fine', text: `Version ${APP_VERSION}. Like any website, ChemSweeper reaches you through a hosting service (Cloudflare), which handles basic connection details such as IP addresses to deliver the page.` }),
  );
  actions.append(h('button', { type: 'button', class: 'primary', text: 'Close', onclick: () => d.close() }));
  d.showModal();
}

/* ---------------- Rendering ---------------- */
function renderAll() {
  const view = engine.playerView(game);
  board.render(view);
  const left = game.hazardCount - view.flagsPlaced;
  renderLcd($('hazard-lcd'), left, 3);
  $('hazard-text').textContent = `${left} hazards left to mark`;
  renderLcd($('timer-lcd'), Math.floor(save.gameMeta.elapsedMs / 1000), 3);
  $('timer-text').textContent = `${Math.floor(save.gameMeta.elapsedMs / 1000)} seconds`;
  const face = $('face');
  face.dataset.state = game.status;
  face.querySelector('use').setAttribute('href', `assets/sprites.svg#${game.status === 'won' ? 'flask-won' : game.status === 'lost' ? 'flask-lost' : 'flask'}`);
  $('board').classList.toggle('probing', probing);
  $('status-board').textContent = `${BOARD_NAMES[save.settings.board] || 'Custom'}${game.noGuess ? (game.verified ? ' · no-guess ✓' : ' · no-guess') : ''}`;
  $('status-mode').textContent = FREQUENCY_INFO[save.settings.frequency]?.[0] || '';
  syncTimer();
  renderTools();
}

function renderTools() {
  $('energy-value').textContent = String(save.learning.energy);
  $('cost-spectrometer').textContent = `${COSTS.spectrometer} kJ`;
  $('cost-probe').textContent = `${COSTS.probe} kJ`;
  $('cost-shield').textContent = `${COSTS.shield} kJ`;
  const playing = game?.status === 'playing';
  $('tool-spectrometer').disabled = !playing;
  $('tool-probe').disabled = !playing;
  $('tool-shield').disabled = !playing || game.shieldArmed;
  $('tool-probe').setAttribute('aria-pressed', String(probing));
  const ask = $('ask-question');
  ask.classList.toggle('ready', pendingQuestion);
  const badge = $('question-badge');
  badge.hidden = !pendingQuestion;
  badge.textContent = pendingQuestion ? '!' : '';
  ask.setAttribute('aria-label', pendingQuestion ? 'Lab question ready' : 'Lab question');
  const flagMode = save.settings.input === 'flag';
  $('mode-toggle').setAttribute('aria-pressed', String(flagMode));
  $('mode-label').textContent = flagMode ? 'Tap: mark' : 'Tap: reveal';
}

/* ---------------- Wiring ---------------- */
function wireUi() {
  document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.open;
    if (id === 'notebook') showNotebook();
    else if (id === 'settings') showSettings();
    else if (id === 'new-dialog') showNewDialog();
    else if (id === 'help') showHelp();
    else if (id === 'about') showAbout();
  }));
  $('study-open').addEventListener('click', () => openStudy());
  $('face').addEventListener('click', () => newSample());
  $('ask-question').addEventListener('click', () => { pendingQuestion = false; clearTimeout(questionTimer); askNext({ contextLabel: 'Lab question' }); });
  $('tool-spectrometer').addEventListener('click', useSpectrometer);
  $('tool-probe').addEventListener('click', toggleProbe);
  $('tool-shield').addEventListener('click', armShield);
  $('mode-toggle').addEventListener('click', () => { save.settings.input = save.settings.input === 'flag' ? 'reveal' : 'flag'; persist(); renderTools(); announce(save.settings.input === 'flag' ? 'Tapping now marks hazards.' : 'Tapping now reveals tiles.'); });
  const zoom = (d) => {
    const cur = tileZoom ?? parseInt(getComputedStyle(document.documentElement).getPropertyValue('--tile-size'), 10) ?? 30;
    tileZoom = Math.max(20, Math.min(48, cur + d));
    document.documentElement.style.setProperty('--tile-size', `${tileZoom}px`);
  };
  $('zoom-in').addEventListener('click', () => zoom(4));
  $('zoom-out').addEventListener('click', () => zoom(-4));
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyDisplaySettings);
  document.addEventListener('keydown', (e) => {
    if (anyDialogOpen() || e.target.matches('input, select, textarea')) return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key.toLowerCase();
    if (k === 'n' && !e.target.closest('.board')) { e.preventDefault(); showNewDialog(); }
    else if (k === 'l' && !e.target.closest('.board')) { e.preventDefault(); showNotebook(); }
    else if (k === 'escape' && probing) { probing = false; renderTools(); setStatus('Probe cancelled.'); }
  });
  window.addEventListener('pagehide', () => { tick(); persist(); });
}

boot();
