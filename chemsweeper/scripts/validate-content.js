// Validates all ChemSweeper content and builds content/bundle.json + docs/content-audit.md.
// Usage: node scripts/validate-content.js [--promote] [--quiet]
//   --promote  rewrite questions with review "draft" that pass every check to "auto-validated"
// Exit code 1 if any error is found (the bundle is not written).
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFormula } from '../src/chem/formula.js';
import { parseEquation, checkBalance, balance } from '../src/chem/equation.js';
import { tokenize } from '../src/chem/notation.js';
import { TEMPLATES } from '../src/learning/templates.js';
import { createRng } from '../src/engine/rng.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const C = (p) => join(ROOT, 'content', p);
const args = new Set(process.argv.slice(2));
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

const TYPES = new Set(['mc', 'multi', 'tf', 'numeric', 'balance', 'order']);
const REVIEW = new Set(['draft', 'auto-validated', 'scientifically-reviewed', 'educator-reviewed', 'published', 'retired']);
const HUMAN_REVIEW = new Set(['scientifically-reviewed', 'educator-reviewed', 'published']);
const CRITERIA = new Set(['A', 'B', 'C', 'D']);
const ARROW = /(->|→|<=>|⇌)/;

export function validateAll() {
  const errors = [];
  const warnings = [];
  const err = (where, msg) => errors.push(`${where}: ${msg}`);
  const warn = (where, msg) => warnings.push(`${where}: ${msg}`);

  const curriculum = readJson(C('curriculum.json'));
  const references = readJson(C('references.json')).references;
  const refIds = new Set(references.map(r => r.id));
  const reviews = existsSync(C('reviews.json')) ? readJson(C('reviews.json')) : { reviews: [] };
  const reviewed = new Map(reviews.reviews.map(r => [r.questionId, r]));
  const elements = readJson(C('elements.json'));

  const modules = [];
  const objectives = new Map();     // id -> { module, topic, text }
  const misconceptions = new Map(); // id -> module
  const notebook = {};
  for (const m of curriculum.modules) {
    const file = C(`curriculum/${m.id}.json`);
    const mod = { ...m, topics: [], misconceptions: [] };
    if (existsSync(file)) {
      const cm = readJson(file);
      if (cm.module !== m.id) err(`curriculum/${m.id}.json`, `module field is "${cm.module}"`);
      const topicIds = new Set();
      for (const t of cm.topics || []) {
        if (topicIds.has(t.id)) err(`curriculum/${m.id}`, `duplicate topic ${t.id}`);
        topicIds.add(t.id);
        for (const o of t.objectives || []) {
          if (objectives.has(o.id)) err(`curriculum/${m.id}`, `duplicate objective ${o.id}`);
          objectives.set(o.id, { module: m.id, topic: t.id, text: o.text });
          checkMarkup(`curriculum/${m.id} objective ${o.id}`, o.text, err);
        }
      }
      for (const mc of cm.misconceptions || []) {
        if (misconceptions.has(mc.id)) err(`curriculum/${m.id}`, `duplicate misconception ${mc.id}`);
        misconceptions.set(mc.id, m.id);
        checkMarkup(`misconception ${mc.id}`, mc.text, err);
        checkMarkup(`misconception ${mc.id}`, mc.correction, err);
      }
      mod.topics = cm.topics || [];
      mod.misconceptions = cm.misconceptions || [];
    } else if (m.mvp) err(`curriculum/${m.id}.json`, 'missing (module is marked mvp)');
    modules.push(mod);
    const nbFile = C(`notebook/${m.id}.json`);
    if (existsSync(nbFile)) notebook[m.id] = readJson(nbFile);
  }
  const moduleIds = new Set(modules.map(m => m.id));
  const topicOf = (mid, tid) => modules.find(m => m.id === mid)?.topics.some(t => t.id === tid);

  /* ---------- Questions ---------- */
  const questions = [];
  const files = {};
  const ids = new Map();
  for (const f of readdirSync(C('questions')).filter(f => f.endsWith('.json')).sort()) {
    const data = readJson(C(`questions/${f}`));
    files[f] = data;
    const mod = modules.find(m => m.id === data.module);
    if (!mod) { err(`questions/${f}`, `unknown module ${data.module}`); continue; }
    for (const q of data.questions || []) {
      const where = `${q.id ?? '(no id)'} [${f}]`;
      if (ids.has(q.id)) err(where, `duplicate id (also in ${ids.get(q.id)})`);
      ids.set(q.id, f);
      if (!String(q.id).startsWith(`${mod.prefix}-`)) err(where, `id should start with "${mod.prefix}-"`);
      if (q.module !== data.module) err(where, `module "${q.module}" does not match file module "${data.module}"`);
      validateQuestion(q, where, { err, warn, moduleIds, topicOf, objectives, misconceptions, refIds });
      if (HUMAN_REVIEW.has(q.review) && !reviewed.has(q.id)) err(where, `review "${q.review}" needs a recorded human review in content/reviews.json`);
      questions.push({ q, file: f });
    }
  }

  /* ---------- Templates (validate a sample of generated variants) ---------- */
  const templateStats = [];
  for (const t of TEMPLATES) {
    const rng = createRng(12345);
    const seen = new Set();
    let bad = 0;
    const tErrs = new Set();
    for (let i = 0; i < 40; i++) {
      const q = t.generate(rng);
      seen.add(q.id);
      const local = [];
      validateQuestion(q, `${q.id} [template]`, { err: (w, m) => local.push(m), warn: () => {}, moduleIds, topicOf, objectives, misconceptions, refIds, template: true });
      if (local.length) { bad++; local.forEach(m => tErrs.add(m)); }
    }
    tErrs.forEach(m => err(`template ${t.id}`, `${m} (in ${bad} of 40 variants)`));
    if (!objectives.has(t.objective)) err(`template ${t.id}`, `objective ${t.objective} is not in the curriculum`);
    templateStats.push({ id: t.id, variants: seen.size, bad });
  }

  /* ---------- Near-duplicates ---------- */
  const norm = (s) => String(s).toLowerCase().replace(/\[\[|\]\]|[\^_]\{|\}/g, '').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w.length > 2);
  const sets = questions.map(({ q }) => ({ id: q.id, module: q.module, words: new Set(norm(q.prompt)) }));
  const dupes = [];
  for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) {
    const a = sets[i], b = sets[j];
    if (a.words.size < 4 || b.words.size < 4) continue;
    let inter = 0; for (const w of a.words) if (b.words.has(w)) inter++;
    const jac = inter / (a.words.size + b.words.size - inter);
    if (jac >= 0.999) err(`${a.id} / ${b.id}`, 'identical prompts');
    else if (jac >= 0.8) { dupes.push([a.id, b.id, jac]); warn(`${a.id} / ${b.id}`, `very similar prompts (${Math.round(jac * 100)}% word overlap)`); }
  }

  /* ---------- Notebook ---------- */
  for (const [mid, nb] of Object.entries(notebook)) {
    const where = `notebook/${mid}`;
    if (nb.module !== mid) err(where, 'module field mismatch');
    for (const c of nb.concepts || []) {
      if (!topicOf(mid, c.topic)) err(where, `concept "${c.title}" has unknown topic ${c.topic}`);
      (c.body || []).forEach(p => checkMarkup(where, p, err));
    }
    for (const w of nb.workedExamples || []) [w.problem, w.answer, ...(w.steps || [])].forEach(p => checkMarkup(`${where} worked "${w.title}"`, p, err));
    for (const f of nb.formulas || []) { checkMarkup(where, f.expression, err); checkMarkup(where, f.meaning, err); }
    for (const g of nb.glossary || []) { if (!g.term || !g.definition) err(where, 'glossary entry missing term/definition'); checkMarkup(where, g.definition, err); }
    for (const id of nb.misconceptions || []) if (!misconceptions.has(id)) err(where, `unknown misconception ${id}`);
    for (const id of nb.sources || []) if (!refIds.has(id)) err(where, `unknown source ${id}`);
  }

  /* ---------- Coverage ---------- */
  const objCount = new Map([...objectives.keys()].map(k => [k, 0]));
  for (const { q } of questions) if (q.review !== 'retired') objCount.set(q.objective, (objCount.get(q.objective) || 0) + 1);
  for (const t of TEMPLATES) objCount.set(t.objective, (objCount.get(t.objective) || 0) + 1);
  const uncovered = [...objCount].filter(([, n]) => n === 0).map(([k]) => k);
  uncovered.forEach(o => warn(`objective ${o}`, 'has no questions'));

  return { errors, warnings, curriculum, modules, questions, files, notebook, references, elements, templateStats, dupes, objectives, objCount, uncovered };
}

function validateQuestion(q, where, ctx) {
  const { err, warn, moduleIds, topicOf, objectives, misconceptions, refIds } = ctx;
  if (typeof q.id !== 'string' || !/^[a-z0-9-]+(#\S{1,80})?$/.test(q.id)) err(where, 'invalid id');
  if (!Number.isInteger(q.v) || q.v < 1) err(where, 'v (content version) must be a positive integer');
  if (!moduleIds.has(q.module)) err(where, `unknown module ${q.module}`);
  if (!topicOf(q.module, q.topic)) err(where, `topic ${q.topic} is not in curriculum/${q.module}.json`);
  const obj = objectives.get(q.objective);
  if (!obj) err(where, `objective ${q.objective} is not in the curriculum`);
  else if (obj.module !== q.module || obj.topic !== q.topic) err(where, `objective ${q.objective} belongs to ${obj.module}/${obj.topic}, not ${q.module}/${q.topic}`);
  if (![1, 2, 3, 4].includes(q.level)) err(where, 'level must be 1–4');
  if (!TYPES.has(q.type)) { err(where, `unknown type ${q.type}`); return; }
  if (typeof q.prompt !== 'string' || q.prompt.trim().length < 8) err(where, 'prompt missing or too short');
  if (typeof q.explanation !== 'string' || q.explanation.trim().length < 15) err(where, 'explanation missing or too short');
  if (!Array.isArray(q.sources) || !q.sources.length) err(where, 'needs at least one source');
  else q.sources.forEach(s => { if (!refIds.has(s)) err(where, `unknown source ${s}`); });
  (q.misconceptions || []).forEach(m => { if (!misconceptions.has(m)) err(where, `unknown misconception ${m}`); });
  (q.criteria || []).forEach(c => { if (!CRITERIA.has(c)) err(where, `criteria must be A–D, got ${c}`); });
  if (!REVIEW.has(q.review)) err(where, `review must be one of ${[...REVIEW].join(', ')}`);
  if (q.periodicTable !== undefined && !['allowed', 'hidden'].includes(q.periodicTable)) err(where, 'periodicTable must be "allowed" or "hidden"');
  checkMarkup(where, q.prompt, err);
  checkMarkup(where, q.explanation, err);

  switch (q.type) {
    case 'mc': case 'multi': {
      if (!Array.isArray(q.choices) || q.choices.length < 3 || q.choices.length > 5) { err(where, 'needs 3–5 choices'); break; }
      const texts = q.choices.map(c => String(c?.text ?? '').trim());
      if (texts.some(t => !t)) err(where, 'empty choice text');
      if (new Set(texts).size !== texts.length) err(where, 'duplicate choices'); // case-sensitive: Hf vs HF differ
      if (texts.some(t => /^(all|none) of the above/i.test(t))) warn(where, 'avoid all/none of the above');
      q.choices.forEach(c => { checkMarkup(where, c.text, err); if (c.why) checkMarkup(where, c.why, err); });
      if (q.type === 'mc') {
        if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.choices.length) err(where, 'answer must be a valid choice index');
      } else {
        const a = q.answer;
        if (!Array.isArray(a) || !a.length || a.some(i => !Number.isInteger(i) || i < 0 || i >= q.choices.length) || new Set(a).size !== a.length) err(where, 'multi answer must be distinct valid indices');
        else if (a.length === q.choices.length) err(where, 'multi answer cannot be every choice');
      }
      break;
    }
    case 'tf':
      if (typeof q.answer !== 'boolean') err(where, 'tf answer must be true/false');
      break;
    case 'numeric': {
      if (typeof q.answer !== 'number' || !Number.isFinite(q.answer)) err(where, 'numeric answer must be a finite number');
      const t = q.tolerance;
      if (!t || (t.rel === undefined) === (t.abs === undefined)) err(where, 'tolerance must have exactly one of rel/abs');
      else if (t.rel !== undefined && !(t.rel > 0 && t.rel <= 0.1)) err(where, 'tolerance.rel must be in (0, 0.1]');
      else if (t.abs !== undefined && !(t.abs >= 0 && t.abs <= Math.max(1, Math.abs(q.answer) * 0.1))) err(where, 'tolerance.abs out of range');
      if (!('units' in q) || (q.units !== null && typeof q.units !== 'string')) err(where, 'units must be a string or null');
      if (q.sigFigs && (!Number.isInteger(q.sigFigs.n) || q.sigFigs.n < 1 || q.sigFigs.n > 6 || !['require', 'advise'].includes(q.sigFigs.mode))) err(where, 'invalid sigFigs');
      if (q.given) for (const [k, v] of Object.entries(q.given)) if (typeof v !== 'number' && typeof v !== 'string') err(where, `given ${k} must be a number or string`);
      if (q.calculator === undefined) warn(where, 'numeric question without calculator flag');
      break;
    }
    case 'balance': {
      const eq = parseEquation(q.equation || '');
      if (!eq.ok) { err(where, `equation does not parse: ${eq.error}`); break; }
      const species = [...eq.reactants, ...eq.products];
      if (species.some(s => s.coefficient !== null && s.coefficient !== undefined)) err(where, 'equation must be written without coefficients');
      if (!Array.isArray(q.answer) || q.answer.length !== species.length || q.answer.some(n => !Number.isInteger(n) || n < 1)) { err(where, `answer must be ${species.length} positive integers`); break; }
      const chk = checkBalance(eq, q.answer);
      if (!chk.balanced) err(where, `answer is not balanced: ${chk.problems.join(' ')}`);
      if (q.lowestTerms !== false && !chk.lowestTerms) err(where, 'answer is not in lowest terms');
      const auto = balance(eq);
      if (!auto) err(where, 'equation has no unique balanced solution');
      else if (q.lowestTerms !== false && auto.join() !== q.answer.join()) err(where, `answer ${q.answer} differs from the unique solution ${auto}`);
      break;
    }
    case 'order':
      if (!Array.isArray(q.steps) || q.steps.length < 3 || q.steps.length > 6) err(where, 'order needs 3–6 steps');
      else {
        if (new Set(q.steps).size !== q.steps.length) err(where, 'duplicate steps');
        q.steps.forEach(s => checkMarkup(where, s, err));
      }
      break;
    default: break;
  }
}

/** Every [[...]] segment must be valid chemistry: formulas, ions, isotopes or equations. */
function checkMarkup(where, text, err) {
  if (text === undefined || text === null) return;
  const s = String(text);
  const opens = (s.match(/\[\[/g) || []).length, closes = (s.match(/\]\]/g) || []).length;
  if (opens !== closes) { err(where, `unbalanced [[ ]] in "${s.slice(0, 60)}"`); return; }
  for (const tok of tokenize(s)) {
    if (tok.kind !== 'chem') continue;
    const src = tok.source.trim();
    if (ARROW.test(src)) {
      const eq = parseEquation(src);
      if (!eq.ok) err(where, `invalid equation [[${src}]]: ${eq.error}`);
      continue;
    }
    for (const raw of src.split(/\s\+\s/)) {
      let sp = raw.trim().replace(/\((s|l|g|aq)\)$/, '');
      sp = sp.replace(/^\^\{\d+\}_\{\d+\}/, '').replace(/^\^\{\d+\}/, '').replace(/^\d+(?=[A-Z(\[])/, '');
      if (!sp) { err(where, `empty chemistry in [[${src}]]`); continue; }
      const p = parseFormula(sp);
      if (!p.ok) err(where, `invalid chemistry [[${src}]]: ${p.error}`);
    }
  }
}

function auditReport(r) {
  const lines = [];
  const qs = r.questions.map(x => x.q).filter(q => q.review !== 'retired');
  const by = (f) => { const m = new Map(); qs.forEach(q => m.set(f(q), (m.get(f(q)) || 0) + 1)); return m; };
  lines.push('# Question bank audit', '', `Generated by \`scripts/validate-content.js\`. Do not edit by hand.`, '');
  lines.push(`- Authored questions: **${qs.length}** (plus ${r.templateStats.length} parameterised templates)`);
  lines.push(`- Errors: ${r.errors.length} · Warnings: ${r.warnings.length}`, '');
  lines.push('## By module and level', '', '| Module | Total | L1 Recall | L2 Understanding | L3 Application | L4 Analysis |', '|---|---:|---:|---:|---:|---:|');
  for (const m of r.modules) {
    const mq = qs.filter(q => q.module === m.id);
    if (!mq.length) { lines.push(`| ${m.title} | 0 | | | | |`); continue; }
    const lv = [1, 2, 3, 4].map(l => mq.filter(q => q.level === l).length);
    lines.push(`| ${m.title} | ${mq.length} | ${lv.join(' | ')} |`);
  }
  lines.push('', '## By type', '', '| Type | Count |', '|---|---:|');
  for (const [k, v] of by(q => q.type)) lines.push(`| ${k} | ${v} |`);
  lines.push('', '## Review status', '', '| Status | Count |', '|---|---:|');
  for (const [k, v] of by(q => q.review)) lines.push(`| ${k} | ${v} |`);
  lines.push('', 'No question has had human scientific or educator review yet. `auto-validated` means it passed the structural, chemistry-syntax, equation-balance and duplication checks in this script; it is not a substitute for review by a chemistry teacher.');
  lines.push('', '## Sources cited', '', '| Source | Questions |', '|---|---:|');
  const src = new Map(); qs.forEach(q => q.sources.forEach(s => src.set(s, (src.get(s) || 0) + 1)));
  for (const [k, v] of [...src].sort((a, b) => b[1] - a[1])) lines.push(`| ${k} | ${v} |`);
  lines.push('', '## Templates', '', '| Template | Distinct variants in 40 draws | Invalid |', '|---|---:|---:|');
  r.templateStats.forEach(t => lines.push(`| ${t.id} | ${t.variants} | ${t.bad} |`));
  lines.push('', '## Coverage gaps (objectives with no questions)', '');
  lines.push(r.uncovered.length ? r.uncovered.map(o => `- ${o}`).join('\n') : 'None.');
  lines.push('', '## Possible near-duplicates (≥ 80% word overlap)', '');
  lines.push(r.dupes.length ? r.dupes.map(([a, b, j]) => `- ${a} / ${b} (${Math.round(j * 100)}%)`).join('\n') : 'None.');
  lines.push('', '## Objectives', '', '| Objective | Questions |', '|---|---:|');
  for (const [k, v] of r.objCount) lines.push(`| ${k} | ${v} |`);
  return lines.join('\n') + '\n';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = validateAll();
  if (!args.has('--quiet')) r.warnings.forEach(w => console.warn('warning:', w));
  r.errors.forEach(e => console.error('ERROR:', e));
  console.log(`${r.questions.length} questions, ${r.errors.length} errors, ${r.warnings.length} warnings`);
  if (r.errors.length && !args.has('--allow-errors-dev-only')) process.exit(1);
  if (r.errors.length) console.warn('DEV PREVIEW: writing bundle despite errors. Never deploy this.');
  if (args.has('--promote')) {
    for (const [f, data] of Object.entries(r.files)) {
      let changed = false;
      for (const q of data.questions) if (q.review === 'draft') { q.review = 'auto-validated'; changed = true; }
      if (changed) writeFileSync(C(`questions/${f}`), JSON.stringify(data, null, 2) + '\n');
    }
    console.log('promoted passing drafts to auto-validated');
  }
  const bundle = {
    version: new Date().toISOString().slice(0, 10),
    curriculum: { id: r.curriculum.id, title: r.curriculum.title, note: r.curriculum.note, modules: r.modules },
    questions: r.questions.map(x => x.q).filter(q => q.review !== 'retired' && (q.review !== 'draft' || args.has('--allow-errors-dev-only'))),
    notebook: r.notebook,
    references: r.references,
    elements: r.elements.elements,
  };
  writeFileSync(C('bundle.json'), JSON.stringify(bundle));
  writeFileSync(join(ROOT, 'docs/content-audit.md'), auditReport(r));
  console.log(`wrote content/bundle.json (${bundle.questions.length} playable questions) and docs/content-audit.md`);
}
