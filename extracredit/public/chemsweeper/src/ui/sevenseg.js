// Seven-segment digit display drawn as SVG polygons (original, no font needed).
const NS = 'http://www.w3.org/2000/svg';
// Segments a..g as polygons in a 10x18 box.
const SEG = {
  a: '2,1 8,1 7,2.6 3,2.6',
  b: '8.4,1.6 8.4,8.4 7,7.6 7,3',
  c: '8.4,9.6 8.4,16.4 7,15 7,10.4',
  d: '2,17 8,17 7,15.4 3,15.4',
  e: '1.6,9.6 3,10.4 3,15 1.6,16.4',
  f: '1.6,1.6 3,3 3,7.6 1.6,8.4',
  g: '2,9 3,8.2 7,8.2 8,9 7,9.8 3,9.8',
};
const DIGITS = {
  '0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg', '5': 'acdfg',
  '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', ' ': '',
};

function digitSvg(ch) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 10 18');
  svg.setAttribute('aria-hidden', 'true');
  const on = DIGITS[ch] ?? '';
  for (const [k, pts] of Object.entries(SEG)) {
    const p = document.createElementNS(NS, 'polygon');
    p.setAttribute('points', pts);
    p.setAttribute('class', on.includes(k) ? 'on' : 'off');
    svg.append(p);
  }
  return svg;
}

/** Render a number into `el` as `width` seven-segment digits (clamped, negative shown with a minus). */
export function renderLcd(el, value, width = 3) {
  const max = 10 ** width - 1;
  const min = -(10 ** (width - 1) - 1);
  const v = Math.max(min, Math.min(max, Math.trunc(value)));
  const text = (v < 0 ? '-' + String(-v).padStart(width - 1, '0') : String(v).padStart(width, '0'));
  if (el.dataset.value === text) return;
  el.dataset.value = text;
  el.replaceChildren(...[...text].map(digitSvg));
}
