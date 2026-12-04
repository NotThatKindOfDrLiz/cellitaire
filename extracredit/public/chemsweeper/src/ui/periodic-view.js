// Interactive periodic table (data: content/elements.json, from the PubChem dataset).
import { h } from './dom.js';

const CATEGORY = (groupBlock = '') => {
  const g = groupBlock.toLowerCase();
  if (g.includes('noble')) return 'noble';
  if (g.includes('metalloid')) return 'metalloid';
  if (g.includes('nonmetal') || g.includes('halogen')) return 'nonmetal';
  if (g.includes('metal') || g.includes('lanthanide') || g.includes('actinide')) return 'metal';
  return 'unknown';
};
const CAT_LABEL = { metal: 'Metal', nonmetal: 'Non-metal', noble: 'Noble gas', metalloid: 'Metalloid', unknown: 'Unknown / predicted' };
const CAT_SWATCH = { metal: '#d9e3ef', nonmetal: '#e3efd9', noble: '#ecdff2', metalloid: '#f2ecd6', unknown: '#e2e0da' };

/** Simple 2,8,8,2 shell arrangement — valid for Z ≤ 20 only (the school model). */
export function shellArrangement(z) {
  if (z > 20) return null;
  const caps = [2, 8, 8, 2];
  const out = [];
  let left = z;
  for (const c of caps) { if (left <= 0) break; out.push(Math.min(c, left)); left -= c; }
  return out.join(',');
}

function position(el) {
  // Lanthanides (57–71) and actinides (89–103) go in the two rows below the main table.
  if (el.z >= 57 && el.z <= 71) return { row: 9, col: 3 + (el.z - 57) };
  if (el.z >= 89 && el.z <= 103) return { row: 10, col: 3 + (el.z - 89) };
  return { row: el.period, col: el.group };
}

export function renderPeriodicTable(container, elements, { collected = {} } = {}) {
  let selected = null;
  const detail = h('div', { class: 'el-detail', 'aria-live': 'polite' },
    h('p', { text: 'Select an element to see its details. Use the arrow keys to move around the table.' }));
  const grid = h('div', { class: 'ptable', role: 'group', 'aria-label': 'Periodic table of the elements. Use the arrow keys to move between elements.' });
  const cells = new Map();
  const byPos = new Map();

  const rows = new Map();
  for (const el of elements) {
    const { row, col } = position(el);
    if (!row || !col) continue;
    const cat = CATEGORY(el.category);
    const btn = h('button', {
      type: 'button', class: 'el', tabindex: '-1', 'aria-pressed': 'false',
      dataset: { cat, z: String(el.z) },
      'aria-label': `${el.z} ${el.symbol}, ${el.name}${collected[el.symbol] ? ', collected specimen' : ''}`,
    }, h('span', { text: String(el.z) }), ' ', h('b', { text: el.symbol }), collected[el.symbol] ? h('span', { 'aria-hidden': 'true', text: '★' }) : null);
    btn.style.gridRow = String(row >= 9 ? row + 1 : row);
    btn.style.gridColumn = String(col);
    btn.addEventListener('click', () => select(el, btn));
    cells.set(el.z, btn);
    byPos.set(`${row},${col}`, btn);
    if (!rows.has(row)) rows.set(row, []);
    rows.get(row).push(btn);
  }
  // Placeholders pointing to the f-block rows
  const ph = (row, text) => { const s = h('span', { class: 'el', 'aria-hidden': 'true', text }); s.style.gridRow = String(row); s.style.gridColumn = '3'; return s; };
  grid.append(ph(6, '57–71'), ph(7, '89–103'));
  const gap = h('span', { 'aria-hidden': 'true' }); gap.style.gridRow = '9'; gap.style.gridColumn = '1 / -1'; gap.style.height = '8px';
  grid.append(gap);
  for (const btn of cells.values()) grid.append(btn);

  const first = cells.get(1);
  if (first) first.tabIndex = 0;

  grid.addEventListener('keydown', (e) => {
    const btn = e.target.closest('.el');
    if (!btn) return;
    const z = Number(btn.dataset.z);
    const el = elements.find(x => x.z === z);
    let { row, col } = position(el);
    const step = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key];
    if (!step) return;
    e.preventDefault();
    for (let n = 0; n < 18; n++) {
      row += step[0]; col += step[1];
      if (row < 1 || row > 10 || col < 1 || col > 18) return;
      const target = byPos.get(`${row},${col}`);
      if (target) { btn.tabIndex = -1; target.tabIndex = 0; target.focus(); return; }
    }
  });

  function select(el, btn) {
    if (selected) selected.setAttribute('aria-pressed', 'false');
    selected = btn; btn.setAttribute('aria-pressed', 'true');
    grid.querySelectorAll('.el[tabindex="0"]').forEach(b => { b.tabIndex = -1; });
    btn.tabIndex = 0;
    const cat = CATEGORY(el.category);
    const shells = shellArrangement(el.z);
    const rowsDl = [
      ['Atomic number', String(el.z)],
      ['Relative atomic mass', el.atomicWeight != null ? String(el.atomicWeight) : '—'],
      ['Group', el.group ?? (el.z >= 57 && el.z <= 71 ? 'Lanthanide (f-block)' : el.z >= 89 && el.z <= 103 ? 'Actinide (f-block)' : '—')],
      ['Period', String(el.period)],
      ['Block', el.block ? `${el.block}-block` : '—'],
      ['Type', `${CAT_LABEL[cat]}${el.category ? ` (${el.category})` : ''}`],
      ['State at room temperature', el.standardState || '—'],
      ['Electron configuration', el.electronConfiguration || '—'],
      shells ? ['Shell arrangement (school model)', shells] : null,
      ['Common oxidation states', el.oxidationStates?.length ? el.oxidationStates.join(', ') : '—'],
      ['Electronegativity (Pauling)', el.electronegativity != null ? String(el.electronegativity) : '—'],
    ].filter(Boolean);
    detail.replaceChildren(
      h('h3', { text: `${el.name} (${el.symbol})` }),
      h('dl', {}, rowsDl.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: String(v) })])),
      h('p', { class: 'fine', text: 'Oxidation states depend on the compound; these are commonly observed values. Shell arrangements are a simplified model — electrons do not orbit in fixed circles. Data: PubChem (NIH).' }),
    );
  }

  const legend = h('div', { class: 'legend-row', 'aria-hidden': 'true' },
    Object.entries(CAT_LABEL).map(([k, label]) => { const s = h('span', { text: label }); s.style.setProperty('--sw', CAT_SWATCH[k]); return s; }));
  container.replaceChildren(legend, h('div', { class: 'ptable-wrap' }, grid), detail);
}
