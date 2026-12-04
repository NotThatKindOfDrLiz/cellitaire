// Content markup -> tokens -> accessible DOM / speech text.
//
// Markup rules:
//   Outside [[ ]]:  ^{...} superscript, _{...} subscript, everything else plain text.
//   Inside  [[ ]]:  chemistry. Digits straight after an element symbol or a closing bracket are
//                   subscripts; digits at the start of a species (or after a hydrate dot) are coefficients
//                   (normal size); ^2- ^+ ^{3+} are charges (superscript, '-' shown as a real minus U+2212);
//                   -> → becomes '→' (aria-label "yields"); <=> ⇌ becomes '⇌' ("is in equilibrium with");
//                   (s) (l) (g) (aq) are state symbols; ^{35}_{17}Cl is an isotope (mass number, atomic number).
//
// tokenize() and speak() are pure. render() only uses the document object passed in
// (createDocumentFragment, createElement, createTextNode, setAttribute, appendChild) and never innerHTML.

const MINUS = '−';
const STATE_NAMES = { s: 'solid', l: 'liquid', g: 'gas', aq: 'aqueous' };
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

function chargeDisplay(raw) {
  return raw.replace(/[-−–]/g, MINUS);
}

/** Tokenize the content of a [[ ]] block into chemistry parts. */
export function tokenizeChem(src) {
  const parts = [];
  let i = 0;
  let speciesStart = true; // at the start of a species: digits are a coefficient
  let afterSymbol = false; // last thing was an element symbol or closing bracket: digits are subscripts
  const push = (type, text, extra) => {
    const last = parts[parts.length - 1];
    if (type === 'text' && last && last.type === 'text' && !extra) { last.text += text; return; }
    parts.push({ type, text, ...extra });
  };

  while (i < src.length) {
    const rest = src.slice(i);
    let m;
    // arrows
    if ((m = /^(<=>|<->|⇌)/.exec(rest))) {
      push('arrow', '⇌', { label: 'is in equilibrium with' });
      i += m[0].length; speciesStart = true; afterSymbol = false; continue;
    }
    if ((m = /^(->|→|⟶)/.exec(rest))) {
      push('arrow', '→', { label: 'yields' });
      i += m[0].length; speciesStart = true; afterSymbol = false; continue;
    }
    // isotope prescript at the start of a species: ^{35}_{17}Cl or ^{35}Cl
    if (speciesStart && (m = /^\^\{(\d+)\}(?:_\{(\d+)\})?([A-Z][a-z]?)/.exec(rest))) {
      parts.push({ type: 'isotope', mass: m[1], atomic: m[2] ?? null, symbol: m[3], text: m[3] });
      i += m[0].length; speciesStart = false; afterSymbol = true; continue;
    }
    // charge
    if ((m = /^\^(\{([^}]*)\}|\d*[+\-−])/.exec(rest))) {
      const raw = m[2] !== undefined ? m[2] : m[1];
      push('sup', chargeDisplay(raw), { charge: true });
      i += m[0].length; afterSymbol = false; speciesStart = false; continue;
    }
    // state symbol
    if ((m = /^\((s|l|g|aq)\)/.exec(rest))) {
      push('state', m[0], { state: m[1] });
      i += m[0].length; afterSymbol = false; continue;
    }
    const ch = src[i];
    if (ch >= '0' && ch <= '9') {
      m = /^\d+/.exec(rest);
      if (afterSymbol) push('sub', m[0]);
      else if (speciesStart) push('coef', m[0]);
      else push('text', m[0]);
      i += m[0].length; continue;
    }
    if (ch === '+' && /^\s/.test(src[i + 1] ?? ' ') && (i === 0 || /\s/.test(src[i - 1]))) {
      push('plus', '+');
      i++; speciesStart = true; afterSymbol = false; continue;
    }
    if (ch === '·' || ch === '*' || ch === '•') {
      push('dot', '·');
      i++; speciesStart = true; afterSymbol = false; continue;
    }
    if ((m = /^[A-Z][a-z]?/.exec(rest))) {
      push('element', m[0]);
      i += m[0].length; speciesStart = false; afterSymbol = true; continue;
    }
    if (ch === ')' || ch === ']') {
      push('text', ch);
      i++; afterSymbol = true; speciesStart = false; continue;
    }
    if (ch === '(' || ch === '[') {
      push('text', ch);
      i++; afterSymbol = false; speciesStart = false; continue;
    }
    if (/\s/.test(ch)) {
      push('text', ch);
      i++; afterSymbol = false;
      continue;
    }
    // electron 'e' (followed by a charge) or any other character: plain text
    push('text', ch);
    i++; afterSymbol = false; speciesStart = false;
  }
  return parts;
}

/**
 * tokenize('Water is [[H2O]], 10^{23}') ->
 *   [{ kind: 'text', text: 'Water is ' }, { kind: 'chem', source: 'H2O', parts: [...] }, { kind: 'text', text: ', 10' }, { kind: 'sup', text: '23' }]
 */
export function tokenize(markup) {
  const tokens = [];
  const s = String(markup ?? '');
  let i = 0;
  let text = '';
  const flush = () => { if (text) { tokens.push({ kind: 'text', text }); text = ''; } };
  while (i < s.length) {
    if (s.startsWith('[[', i)) {
      const end = s.indexOf(']]', i + 2);
      if (end !== -1) {
        // allow ']' inside (e.g. [Fe(CN)6]^4-) by taking the first ']]'
        flush();
        const source = s.slice(i + 2, end);
        tokens.push({ kind: 'chem', source, parts: tokenizeChem(source) });
        i = end + 2;
        continue;
      }
    }
    const m = /^([\^_])\{([^{}]*)\}/.exec(s.slice(i));
    if (m) {
      flush();
      tokens.push({ kind: m[1] === '^' ? 'sup' : 'sub', text: m[2].replace(/^-/, MINUS) });
      i += m[0].length;
      continue;
    }
    text += s[i];
    i++;
  }
  flush();
  return tokens;
}

function el(doc, tag, text, cls) {
  const node = doc.createElement(tag);
  if (cls) node.setAttribute('class', cls);
  if (text !== undefined) node.appendChild(doc.createTextNode(text));
  return node;
}

/** Build a DocumentFragment for the markup using only the given document. */
export function render(markup, doc = globalThis.document) {
  const frag = doc.createDocumentFragment();
  for (const tok of tokenize(markup)) {
    if (tok.kind === 'text') frag.appendChild(doc.createTextNode(tok.text));
    else if (tok.kind === 'sup') frag.appendChild(el(doc, 'sup', tok.text));
    else if (tok.kind === 'sub') frag.appendChild(el(doc, 'sub', tok.text));
    else if (tok.kind === 'chem') {
      const span = el(doc, 'span', undefined, 'chem');
      for (const p of tok.parts) {
        switch (p.type) {
          case 'sub': span.appendChild(el(doc, 'sub', p.text)); break;
          case 'sup': span.appendChild(el(doc, 'sup', p.text)); break;
          case 'arrow': {
            const a = el(doc, 'span', ` ${p.text} `, 'arrow');
            a.setAttribute('role', 'img');
            a.setAttribute('aria-label', p.label);
            span.appendChild(a);
            break;
          }
          case 'isotope': {
            const iso = el(doc, 'span', undefined, 'isotope');
            iso.appendChild(el(doc, 'sup', p.mass));
            if (p.atomic) iso.appendChild(el(doc, 'sub', p.atomic));
            iso.appendChild(doc.createTextNode(p.symbol));
            span.appendChild(iso);
            break;
          }
          case 'plus': span.appendChild(doc.createTextNode('+')); break;
          default: span.appendChild(doc.createTextNode(p.text));
        }
      }
      frag.appendChild(span);
    }
  }
  return frag;
}

function speakCharge(text) {
  const m = /^(\d*)([+−])$/.exec(text);
  if (!m) return `charge ${text.replace(MINUS, 'minus ')}`;
  const n = m[1] === '' ? 1 : Number(m[1]);
  const sign = m[2] === '+' ? 'plus' : 'minus';
  if (n === 1) return sign;
  return `${NUMBER_WORDS[n] ?? n} ${sign}`;
}

function speakSup(text) {
  // outside chemistry: exponents
  const t = text.replace(MINUS, '-');
  if (/^-?\d+$/.test(t)) return ` to the power ${t.startsWith('-') ? 'minus ' + t.slice(1) : t}`;
  return ` superscript ${text}`;
}

/** Plain text for screen readers: 'H 2 O', 'S O 4 two minus', 'yields'. */
export function speak(markup) {
  const out = [];
  for (const tok of tokenize(markup)) {
    if (tok.kind === 'text') out.push(tok.text);
    else if (tok.kind === 'sup') out.push(speakSup(tok.text));
    else if (tok.kind === 'sub') out.push(` ${tok.text}`);
    else {
      const words = [];
      for (const p of tok.parts) {
        switch (p.type) {
          case 'element': case 'sub': case 'coef': words.push(p.text); break;
          case 'sup': words.push(p.charge ? speakCharge(p.text) : p.text); break;
          case 'arrow': words.push(p.label); break;
          case 'plus': words.push('plus'); break;
          case 'dot': words.push('dot'); break;
          case 'state': words.push(STATE_NAMES[p.state] ?? p.text); break;
          case 'isotope':
            words.push(`${p.symbol}-${p.mass}${p.atomic ? ` (mass number ${p.mass}, atomic number ${p.atomic})` : ''}`);
            break;
          default: {
            const t = p.text.trim();
            if (t) words.push(t);
          }
        }
      }
      out.push(words.join(' '));
    }
  }
  return out.join('').replace(/\s+/g, ' ').trim();
}
