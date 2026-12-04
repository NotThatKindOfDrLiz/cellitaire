// Render a question figure (line or bar chart as SVG, table, or short document).
import { h, fr } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}, text) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text != null) el.textContent = fr(text);
  return el;
}

const label = (axis) => axis.unit ? `${axis.label} (${axis.unit})` : axis.label;
const num = (v) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100)).replace('.', ',');

function niceStep(range) {
  const raw = range / 5;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  for (const m of [1, 2, 2.5, 5, 10]) if (raw <= m * mag) return m * mag;
  return 10 * mag;
}

function chart(f) {
  const W = 380, H = 230, L = 52, R = 14, T = 12, B = 48;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': describe(f) });
  const ys = f.points.map(p => p[1]);
  const yMin = Math.min(0, ...ys);
  const step = niceStep(Math.max(...ys) - yMin);
  const yMax = Math.ceil(Math.max(...ys) / step) * step || step;
  const Y = (v) => T + (H - T - B) * (1 - (v - yMin) / (yMax - yMin));
  for (let v = yMin; v <= yMax + 1e-9; v += step) {
    svg.append(s('line', { class: 'gridl', x1: L, x2: W - R, y1: Y(v), y2: Y(v) }));
    svg.append(s('text', { x: L - 6, y: Y(v) + 4, 'text-anchor': 'end' }, num(v)));
  }
  const bar = f.kind === 'bar';
  const n = f.points.length;
  let X;
  if (bar || typeof f.points[0][0] !== 'number') {
    const band = (W - L - R) / n;
    X = (i) => L + band * (i + 0.5);
    f.points.forEach((p, i) => {
      if (bar) svg.append(s('rect', { class: 'barr', x: X(i) - band * 0.3, width: band * 0.6, y: Y(Math.max(0, p[1])), height: Math.abs(Y(p[1]) - Y(0)) }));
      svg.append(s('text', { x: X(i), y: H - B + 16, 'text-anchor': 'middle' }, typeof p[0] === 'number' ? num(p[0]) : p[0]));
    });
    if (!bar) {
      svg.append(s('polyline', { class: 'series', points: f.points.map((p, i) => `${X(i)},${Y(p[1])}`).join(' ') }));
      f.points.forEach((p, i) => svg.append(s('circle', { class: 'dot', cx: X(i), cy: Y(p[1]), r: 3.5 })));
    }
  } else {
    const xs = f.points.map(p => p[0]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs);
    X = (v) => L + (W - L - R) * ((v - x0) / ((x1 - x0) || 1));
    svg.append(s('polyline', { class: 'series', points: f.points.map(p => `${X(p[0])},${Y(p[1])}`).join(' ') }));
    for (const p of f.points) {
      svg.append(s('circle', { class: 'dot', cx: X(p[0]), cy: Y(p[1]), r: 3.5 }));
      svg.append(s('text', { x: X(p[0]), y: H - B + 16, 'text-anchor': 'middle' }, num(p[0])));
    }
  }
  svg.append(s('line', { class: 'axis', x1: L, x2: L, y1: T, y2: H - B }));
  svg.append(s('line', { class: 'axis', x1: L, x2: W - R, y1: Y(Math.max(0, yMin)), y2: Y(Math.max(0, yMin)) }));
  svg.append(s('text', { x: (L + W - R) / 2, y: H - 8, 'text-anchor': 'middle', 'font-weight': 700 }, label(f.x)));
  svg.append(s('text', { x: 12, y: (T + H - B) / 2, 'text-anchor': 'middle', transform: `rotate(-90 12 ${(T + H - B) / 2})`, 'font-weight': 700 }, label(f.y)));
  return svg;
}

/** Text alternative for screen readers: every point read out. */
export function describe(f) {
  const pts = f.points.map(p => `${typeof p[0] === 'number' ? num(p[0]) : p[0]} : ${num(p[1])}`).join(' ; ');
  return fr(`${f.kind === 'bar' ? 'Diagramme en barres' : 'Graphique'} « ${f.title} ». ${label(f.x)} en abscisse, ${label(f.y)} en ordonnée. Valeurs : ${pts}.`);
}

export function renderFigure(f) {
  if (!f) return null;
  if (f.kind === 'line' || f.kind === 'bar') return h('figure', { class: 'fig' }, h('figcaption', { text: f.title }), chart(f));
  if (f.kind === 'table') {
    return h('figure', { class: 'fig' }, f.title ? h('figcaption', { text: f.title }) : null,
      h('table', {}, h('thead', {}, h('tr', {}, f.headers.map(t => h('th', { scope: 'col', text: t })))),
        h('tbody', {}, f.rows.map(r => h('tr', {}, r.map(c => h('td', { text: String(c) })))))));
  }
  if (f.kind === 'doc') return h('figure', { class: 'fig' }, h('figcaption', { text: f.title || 'Document' }), h('p', { class: 'doc', text: f.text }));
  return null;
}
