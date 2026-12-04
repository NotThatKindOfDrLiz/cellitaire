import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, tokenizeChem, render, speak } from '../../src/chem/notation.js';

// Minimal fake DOM: enough for render(), and a serialiser to compare structure.
function fakeDocument() {
  const calls = [];
  const node = (type, props) => ({
    ...props,
    nodeType: type,
    childNodes: [],
    attributes: {},
    appendChild(child) { this.childNodes.push(child); return child; },
    setAttribute(name, value) { this.attributes[name] = String(value); },
  });
  const doc = {
    calls,
    createDocumentFragment() { calls.push('fragment'); return node('fragment', {}); },
    createElement(tag) { calls.push(`element:${tag}`); return node('element', { tagName: tag }); },
    createTextNode(text) { calls.push('text'); return node('text', { textContent: text }); },
  };
  return doc;
}
function html(n) {
  if (n.nodeType === 'text') return n.textContent;
  const inner = n.childNodes.map(html).join('');
  if (n.nodeType === 'fragment') return inner;
  const attrs = Object.entries(n.attributes).map(([k, v]) => ` ${k}="${v}"`).join('');
  return `<${n.tagName}${attrs}>${inner}</${n.tagName}>`;
}
const renderHtml = (markup) => html(render(markup, fakeDocument()));

test('tokenize: text, sup, sub and chem', () => {
  const t = tokenize('Water is [[H2O]]. N_{A} = 6.022 × 10^{23} mol^{-1}');
  assert.deepEqual(t.map((x) => x.kind), ['text', 'chem', 'text', 'sub', 'text', 'sup', 'text', 'sup']);
  assert.equal(t[1].source, 'H2O');
  assert.equal(t[3].text, 'A');
  assert.equal(t[5].text, '23');
  assert.equal(t[7].text, '−1');
});

test('tokenize: unclosed [[ is plain text', () => {
  assert.deepEqual(tokenize('a [[H2O'), [{ kind: 'text', text: 'a [[H2O' }]);
});

test('tokenizeChem: subscripts, coefficients, charges', () => {
  const kinds = (s) => tokenizeChem(s).map((p) => `${p.type}:${p.text}`);
  assert.deepEqual(kinds('H2O'), ['element:H', 'sub:2', 'element:O']);
  assert.deepEqual(kinds('2H2O'), ['coef:2', 'element:H', 'sub:2', 'element:O']);
  assert.deepEqual(kinds('Ca(OH)2'), ['element:Ca', 'text:(', 'element:O', 'element:H', 'text:)', 'sub:2']);
  assert.deepEqual(kinds('SO4^2-'), ['element:S', 'element:O', 'sub:4', 'sup:2−']);
  assert.deepEqual(kinds('Fe^3+'), ['element:Fe', 'sup:3+']);
  assert.deepEqual(kinds('Cl^-'), ['element:Cl', 'sup:−']);
  assert.deepEqual(kinds('PO4^{3-}'), ['element:P', 'element:O', 'sub:4', 'sup:3−']);
  assert.deepEqual(kinds('CuSO4·5H2O'), ['element:Cu', 'element:S', 'element:O', 'sub:4', 'dot:·', 'coef:5', 'element:H', 'sub:2', 'element:O']);
  assert.deepEqual(kinds('e^-'), ['text:e', 'sup:−']);
});

test('tokenizeChem: equations, states, arrows', () => {
  const parts = tokenizeChem('2H2(g) + O2(g) -> 2H2O(l)');
  assert.deepEqual(parts.map((p) => p.type), [
    'coef', 'element', 'sub', 'state', 'text', 'plus', 'text', 'element', 'sub', 'state', 'text', 'arrow', 'text',
    'coef', 'element', 'sub', 'element', 'state',
  ]);
  const arrow = parts.find((p) => p.type === 'arrow');
  assert.equal(arrow.text, '→');
  assert.equal(arrow.label, 'yields');
  const eq = tokenizeChem('N2 + 3H2 <=> 2NH3').find((p) => p.type === 'arrow');
  assert.equal(eq.text, '⇌');
  assert.equal(eq.label, 'is in equilibrium with');
  // '+' inside a charge is not a plus sign between species
  const ions = tokenizeChem('Cu + 2Ag^+ -> Cu^2+ + 2Ag');
  assert.equal(ions.filter((p) => p.type === 'plus').length, 2);
  assert.deepEqual(ions.filter((p) => p.type === 'sup').map((p) => p.text), ['+', '2+']);
  assert.deepEqual(ions.filter((p) => p.type === 'coef').map((p) => p.text), ['2', '2']);
});

test('tokenizeChem: isotopes', () => {
  const [iso] = tokenizeChem('^{35}_{17}Cl');
  assert.deepEqual(iso, { type: 'isotope', mass: '35', atomic: '17', symbol: 'Cl', text: 'Cl' });
  const ion = tokenizeChem('^{23}_{11}Na^+');
  assert.equal(ion[0].type, 'isotope');
  assert.equal(ion[1].type, 'sup');
  assert.equal(ion[1].text, '+');
  assert.equal(tokenizeChem('^{14}C')[0].atomic, null);
});

test('render: builds DOM without innerHTML', () => {
  assert.equal(renderHtml('[[H2O]]'), '<span class="chem">H<sub>2</sub>O</span>');
  assert.equal(renderHtml('[[SO4^2-]]'), '<span class="chem">SO<sub>4</sub><sup>2−</sup></span>');
  assert.equal(renderHtml('[[2H2O]]'), '<span class="chem">2H<sub>2</sub>O</span>');
  assert.equal(renderHtml('[[^{35}_{17}Cl]]'),
    '<span class="chem"><span class="isotope"><sup>35</sup><sub>17</sub>Cl</span></span>');
  assert.equal(renderHtml('[[A -> B]]'),
    '<span class="chem">A <span class="arrow" role="img" aria-label="yields"> → </span> B</span>');
  assert.equal(renderHtml('[[N2 <=> N2]]'),
    '<span class="chem">N<sub>2</sub> <span class="arrow" role="img" aria-label="is in equilibrium with"> ⇌ </span> N<sub>2</sub></span>');
  assert.equal(renderHtml('6.022 × 10^{23} mol^{-1}'), '6.022 × 10<sup>23</sup> mol<sup>−1</sup>');
  assert.equal(renderHtml('plain'), 'plain');
});

test('render: markup-looking text stays as text nodes', () => {
  const doc = fakeDocument();
  const frag = render('<img src=x onerror=alert(1)> [[<b>]]', doc);
  assert.equal(frag.childNodes[0].nodeType, 'text');
  assert.equal(frag.childNodes[0].textContent, '<img src=x onerror=alert(1)> ');
  assert.ok(!doc.calls.includes('element:img'));
  assert.ok(!doc.calls.includes('element:b'));
});

test('speak: screen-reader text', () => {
  assert.equal(speak('[[H2O]]'), 'H 2 O');
  assert.equal(speak('[[SO4^2-]]'), 'S O 4 two minus');
  assert.equal(speak('[[Fe^3+]]'), 'Fe three plus');
  assert.equal(speak('[[Na^+]]'), 'Na plus');
  assert.equal(speak('[[2H2(g) + O2(g) -> 2H2O(l)]]'), '2 H 2 gas plus O 2 gas yields 2 H 2 O liquid');
  assert.equal(speak('[[N2 + 3H2 <=> 2NH3]]'), 'N 2 plus 3 H 2 is in equilibrium with 2 N H 3');
  assert.equal(speak('[[^{35}_{17}Cl]]'), 'Cl-35 (mass number 35, atomic number 17)');
  assert.equal(speak('Water, [[H2O]], is polar.'), 'Water, H 2 O, is polar.');
  assert.equal(speak('10^{23} mol^{-1}'), '10 to the power 23 mol to the power minus 1');
  assert.equal(speak('[[e^-]]'), 'e minus');
});
