// Validate the question bank (content/questions/*.json) and write content/bundle.json.
// Usage: node scripts/validate-questions.js [--quiet] [--no-write]
// Exits 1 on any error. Every rule here is documented in docs/content-guide.md.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'content/questions');
const quiet = process.argv.includes('--quiet');
const noWrite = process.argv.includes('--no-write');

export const CHAPTERS = {
  1: 'Nutrition des animaux',
  2: 'Nutrition des végétaux',
  3: 'Alimentation humaine',
  4: "L'organisme pendant un effort physique",
  5: 'Séismes et risques sismiques',
  6: 'Volcans',
  7: 'La dynamique des fluides sur Terre',
};
const TYPES = new Set(['qcm', 'vf', 'ordre', 'raisonnement']);
const SKILLS = new Set(['connaissance', 'graphique', 'document', 'raisonnement', 'schema']);
const FIGURES = new Set(['line', 'bar', 'table', 'doc']);

export function validateQuestion(q, file) {
  const errs = [];
  const e = (m) => errs.push(`${file} ${q?.id ?? '?'}: ${m}`);
  const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
  if (!q || typeof q !== 'object') return [`${file}: entry is not an object`];
  if (!/^c[1-7]-\d{3}$/.test(q.id ?? '')) e('id must look like c1-001');
  if (!CHAPTERS[q.chapter]) e('chapter must be 1-7');
  else if (!q.id?.startsWith(`c${q.chapter}-`)) e('id prefix must match chapter');
  if (![1, 2, 3].includes(q.level)) e('level must be 1, 2 or 3');
  if (!TYPES.has(q.type)) e(`type must be one of ${[...TYPES]}`);
  if (!SKILLS.has(q.skill)) e(`skill must be one of ${[...SKILLS]}`);
  if (!str(q.prompt, 400)) e('prompt: 1-400 characters');
  if (!str(q.explanation, 600)) e('explanation: 1-600 characters');
  if (q.type === 'qcm' || q.type === 'raisonnement') {
    if (!Array.isArray(q.choices) || q.choices.length !== 4) e('choices: exactly 4');
    else {
      if (!q.choices.every(c => str(c, 160))) e('each choice: 1-160 characters');
      if (new Set(q.choices.map(c => c.trim())).size !== 4) e('choices must be distinct');
      if (q.choices.some(c => /toutes les réponses|aucune des réponses|all of the above/i.test(c))) e('no "toutes/aucune des réponses" choices');
    }
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) e('answer: index 0-3');
    if (q.why !== undefined && (!Array.isArray(q.why) || q.why.length !== 4 || !q.why.every(w => w === '' || str(w, 240)))) e('why: 4 strings (one per choice, "" allowed)');
  }
  if (q.type === 'raisonnement') {
    if (!str(q.vois, 240)) e('raisonnement needs vois ("Je vois que…")');
    if (!str(q.sais, 240)) e('raisonnement needs sais ("Or je sais que…")');
  }
  if (q.type === 'vf' && typeof q.vrai !== 'boolean') e('vf needs vrai: true|false');
  if (q.type === 'ordre') {
    if (!Array.isArray(q.steps) || q.steps.length < 3 || q.steps.length > 5) e('ordre: 3-5 steps');
    else if (!q.steps.every(s => str(s, 120)) || new Set(q.steps).size !== q.steps.length) e('steps: distinct, 1-120 characters');
  }
  if (q.figure !== undefined) {
    const f = q.figure;
    if (!f || !FIGURES.has(f.kind)) e(`figure.kind must be one of ${[...FIGURES]}`);
    else if (f.kind === 'line' || f.kind === 'bar') {
      if (!str(f.title, 120)) e('figure.title required');
      if (!f.x?.label || !f.y?.label) e('figure.x.label and figure.y.label required');
      if (!Array.isArray(f.points) || f.points.length < 2 || f.points.length > 12) e('figure.points: 2-12');
      else if (!f.points.every(p => Array.isArray(p) && p.length === 2 && (typeof p[0] === 'number' || (f.kind === 'bar' && typeof p[0] === 'string')) && typeof p[1] === 'number')) e('figure.points: [x, y] pairs (bar x may be a label)');
    } else if (f.kind === 'table') {
      if (!Array.isArray(f.headers) || f.headers.length < 2) e('figure.headers: at least 2');
      if (!Array.isArray(f.rows) || f.rows.length < 1 || f.rows.length > 8 || !f.rows.every(r => Array.isArray(r) && r.length === f.headers?.length)) e('figure.rows: 1-8 rows matching headers');
    } else if (f.kind === 'doc') {
      if (!str(f.text, 700)) e('figure.text: 1-700 characters');
    }
  }
  const known = new Set(['id', 'chapter', 'level', 'type', 'skill', 'prompt', 'choices', 'answer', 'why', 'vrai', 'steps', 'vois', 'sais', 'figure', 'explanation', 'source']);
  for (const k of Object.keys(q)) if (!known.has(k)) e(`unknown field ${k}`);
  return errs;
}

export function loadAll() {
  const errors = [];
  const all = [];
  for (const f of readdirSync(DIR).filter(f => f.endsWith('.json')).sort()) {
    let data;
    try { data = JSON.parse(readFileSync(join(DIR, f), 'utf8')); } catch (err) { errors.push(`${f}: invalid JSON (${err.message})`); continue; }
    if (!Array.isArray(data)) { errors.push(`${f}: must be an array`); continue; }
    for (const q of data) { errors.push(...validateQuestion(q, f)); all.push(q); }
  }
  const ids = new Map(), prompts = new Map();
  for (const q of all) {
    if (ids.has(q.id)) errors.push(`duplicate id ${q.id}`); ids.set(q.id, 1);
    const key = `${q.prompt}|${q.vois ?? ''}`.toLowerCase().replace(/\s+/g, ' ').trim();
    if (prompts.has(key)) errors.push(`duplicate prompt: ${q.id} and ${prompts.get(key)}`); prompts.set(key, q.id);
  }
  return { questions: all, errors };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { questions, errors } = loadAll();
  for (const m of errors) console.error('ERROR', m);
  if (!quiet || errors.length) {
    const by = {};
    for (const q of questions) { by[q.chapter] ??= { n: 0, types: {} }; by[q.chapter].n++; by[q.chapter].types[q.type] = (by[q.chapter].types[q.type] || 0) + 1; }
    for (const [c, v] of Object.entries(by)) console.log(`chapitre ${c} (${CHAPTERS[c]}): ${v.n}  ${JSON.stringify(v.types)}`);
    console.log(`${questions.length} questions, ${errors.length} errors`);
  }
  if (errors.length) process.exit(1);
  if (!noWrite) writeFileSync(join(ROOT, 'content/bundle.json'), JSON.stringify({ version: 1, chapters: CHAPTERS, questions }) + '\n');
}
