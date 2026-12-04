// Safe calculator: tokenizer + shunting-yard + RPN evaluation. Pure module; never uses eval/Function.
//
// Supports: + - * / ^ (right-associative), unary minus/plus, parentheses, e-notation (6.02e23),
// '×', 'x', '·' as multiply, '÷' as divide, '−' as minus, functions log (base 10), ln, sqrt,
// constant pi (or π). Implicit multiplication is allowed before '(' , a function or pi: 2(3+1), 2pi, 3sqrt(4).

const MAX_LENGTH = 200;
const MAX_DEPTH = 20;
const FUNCS = {
  log: (x) => {
    if (x <= 0) throw new Error('log only works for numbers greater than 0.');
    return Math.log10(x);
  },
  ln: (x) => {
    if (x <= 0) throw new Error('ln only works for numbers greater than 0.');
    return Math.log(x);
  },
  sqrt: (x) => {
    if (x < 0) throw new Error("You can't take the square root of a negative number.");
    return Math.sqrt(x);
  },
};
const BINARY = {
  '+': { prec: 1, right: false, fn: (a, b) => a + b },
  '-': { prec: 1, right: false, fn: (a, b) => a - b },
  '*': { prec: 2, right: false, fn: (a, b) => a * b },
  '/': {
    prec: 2, right: false, fn: (a, b) => {
      if (b === 0) throw new Error("You can't divide by zero.");
      return a / b;
    },
  },
  '^': { prec: 4, right: true, fn: (a, b) => a ** b },
};
const NEG_PREC = 3; // binds looser than ^ (so -2^2 = -4), tighter than * and /

function tokenize(src) {
  const tokens = [];
  let i = 0;
  const s = src.replace(/[−–]/g, '-');
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }
    const num = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s.slice(i));
    if (num) {
      tokens.push({ t: 'num', v: Number(num[0]), text: num[0] });
      i += num[0].length;
      continue;
    }
    if (ch === '×' || ch === '·' || ch === '*') { tokens.push({ t: 'op', v: '*' }); i++; continue; }
    if (ch === '÷' || ch === '/') { tokens.push({ t: 'op', v: '/' }); i++; continue; }
    if (ch === '+' || ch === '-' || ch === '^') { tokens.push({ t: 'op', v: ch }); i++; continue; }
    if (ch === '(' || ch === '[') { tokens.push({ t: '(' }); i++; continue; }
    if (ch === ')' || ch === ']') { tokens.push({ t: ')' }); i++; continue; }
    if (ch === 'π') { tokens.push({ t: 'num', v: Math.PI, text: 'π' }); i++; continue; }
    const word = /^[A-Za-z]+/.exec(s.slice(i));
    if (word) {
      const w = word[0];
      const lower = w.toLowerCase();
      if (lower === 'x') {
        // 'x' is multiply only between two numbers/brackets.
        const prev = tokens[tokens.length - 1];
        if (!prev || !(prev.t === 'num' || prev.t === ')')) throw new Error('"x" can only be used as "times" between two numbers.');
        tokens.push({ t: 'op', v: '*' });
        i += 1;
        continue;
      }
      if (lower === 'pi') { tokens.push({ t: 'num', v: Math.PI, text: 'pi' }); i += 2; continue; }
      if (Object.hasOwn(FUNCS, lower)) { tokens.push({ t: 'fn', v: lower }); i += lower.length; continue; }
      throw new Error(`"${w}" isn't something the calculator understands. You can use log, ln, sqrt and pi.`);
    }
    throw new Error(`The calculator doesn't understand "${ch}".`);
  }
  return tokens;
}

function toRpn(tokens) {
  const out = [];
  const ops = [];
  let depth = 0;
  let prev = null; // previous token kind for unary detection
  const valueEnds = () => prev && (prev.t === 'num' || prev.t === ')');

  for (let k = 0; k < tokens.length; k++) {
    const tok = tokens[k];
    // Implicit multiplication: 2(…), 2pi, 2sqrt(…), (…)(…), (…)2 is not allowed (ambiguous with exponents).
    if (valueEnds() && (tok.t === '(' || tok.t === 'fn' || (tok.t === 'num' && /^(pi|π)$/.test(tok.text)))) {
      pushBinary('*');
    } else if (valueEnds() && tok.t === 'num') {
      throw new Error('Two numbers are next to each other. Put an operator (+ − × ÷) between them.');
    }
    if (tok.t === 'num') { out.push(tok); prev = tok; continue; }
    if (tok.t === 'fn') {
      if (tokens[k + 1]?.t !== '(') throw new Error(`Put brackets after ${tok.v}, like ${tok.v}(100).`);
      ops.push(tok); prev = tok; continue;
    }
    if (tok.t === '(') {
      depth++;
      if (depth > MAX_DEPTH) throw new Error('Too many brackets inside brackets.');
      ops.push(tok); prev = tok; continue;
    }
    if (tok.t === ')') {
      if (prev && prev.t === '(') throw new Error('There is an empty pair of brackets.');
      if (!valueEnds()) throw new Error('Something is missing before a closing bracket.');
      while (ops.length && ops[ops.length - 1].t !== '(') out.push(ops.pop());
      if (!ops.length) throw new Error('There is a closing bracket without an opening one.');
      ops.pop();
      depth--;
      if (ops.length && ops[ops.length - 1].t === 'fn') out.push(ops.pop());
      prev = tok;
      continue;
    }
    // operator
    if (!valueEnds()) {
      if (tok.v === '-') { ops.push({ t: 'neg' }); prev = { t: 'op' }; continue; }
      if (tok.v === '+') { prev = { t: 'op' }; continue; }
      throw new Error(`The "${tok.v === '*' ? '×' : tok.v}" needs a number before it.`);
    }
    pushBinary(tok.v);
    prev = tok;
  }
  if (prev && !valueEnds()) throw new Error('The expression ends too soon. Something is missing at the end.');
  while (ops.length) {
    const op = ops.pop();
    if (op.t === '(') throw new Error('A bracket was opened but not closed.');
    out.push(op);
  }
  return out;

  function pushBinary(v) {
    const me = BINARY[v];
    while (ops.length) {
      const top = ops[ops.length - 1];
      const topPrec = top.t === 'op' ? BINARY[top.v].prec : top.t === 'neg' ? NEG_PREC : -1;
      if (topPrec < 0) break;
      if (topPrec > me.prec || (topPrec === me.prec && !me.right)) out.push(ops.pop());
      else break;
    }
    ops.push({ t: 'op', v });
    prev = { t: 'op' };
  }
}

function run(rpn) {
  const st = [];
  for (const tok of rpn) {
    if (tok.t === 'num') st.push(tok.v);
    else if (tok.t === 'neg') {
      if (!st.length) throw new Error('Something is missing after a minus sign.');
      st.push(-st.pop());
    } else if (tok.t === 'fn') {
      if (!st.length) throw new Error(`${tok.v} needs a number inside its brackets.`);
      st.push(FUNCS[tok.v](st.pop()));
    } else {
      if (st.length < 2) throw new Error('An operator is missing a number.');
      const b = st.pop();
      const a = st.pop();
      st.push(BINARY[tok.v].fn(a, b));
    }
  }
  if (st.length !== 1) throw new Error("The calculator couldn't make sense of that.");
  return st[0];
}

/** evaluate('6.02e23 × 2') -> { ok: true, value } | { ok: false, error } */
export function evaluate(expr) {
  if (typeof expr !== 'string' || expr.trim() === '') return { ok: false, error: 'Type a calculation.' };
  if (expr.length > MAX_LENGTH) return { ok: false, error: `That is too long for the calculator (${MAX_LENGTH} characters at most).` };
  try {
    const value = run(toRpn(tokenize(expr)));
    if (Number.isNaN(value)) return { ok: false, error: "That calculation doesn't have a real-number answer." };
    if (!Number.isFinite(value)) return { ok: false, error: 'The answer is too large for the calculator.' };
    return { ok: true, value };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}
