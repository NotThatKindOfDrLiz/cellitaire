// Deductive Minesweeper solver.
//
// deduce() only ever looks at the player view (what a player can see) plus the
// total hazard count. It never receives hazard positions. Pure: no DOM, no
// Date.now(), no Math.random().

const ALL_TECHNIQUES = ['single', 'subset', 'global', 'exhaustive'];

/** Largest frontier component (in unknown cells) the exhaustive technique enumerates. */
export const EXHAUSTIVE_MAX_CELLS = 24;
/** Hard cap on search nodes per component, so a call is always bounded. */
export const EXHAUSTIVE_MAX_NODES = 250000;
/** Smaller cap for the local windows used on components too big to enumerate whole. */
export const EXHAUSTIVE_WINDOW_NODES = 20000;

// Cell knowledge codes used internally.
const UNKNOWN = 0; // hidden (or a flag we do not trust)
const CLUE = 1; // revealed number
const HAZARD = 2; // certainly a hazard
const SAFE = 3; // certainly safe, not yet revealed (deduced in this call)
const CLEAR = 4; // revealed but no usable number

const nbrCache = new Map();
function neighbourTable(width, height) {
  const key = width + 'x' + height;
  let table = nbrCache.get(key);
  if (table) return table;
  table = new Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const list = [];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < width && ny >= 0 && ny < height) list.push(ny * width + nx);
        }
      }
      table[y * width + x] = list;
    }
  }
  if (nbrCache.size > 32) nbrCache.clear();
  nbrCache.set(key, table);
  return table;
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
function word(n) {
  return n >= 0 && n < WORDS.length ? WORDS[n] : String(n);
}
function plural(n, singular, pluralForm = singular + 's') {
  return `${word(n)} ${n === 1 ? singular : pluralForm}`;
}
function where(index, width) {
  const x = index % width;
  const y = (index - x) / width;
  return `row ${y + 1}, column ${x + 1}`;
}

/**
 * Deductions available from the current player view.
 *
 * view: { width, height, hazardCount?, cells: [{ i, state: 'hidden'|'flagged'|'revealed', count?, hazard? }] }
 * options.totalHazards: total hazards on the board (defaults to view.hazardCount).
 * options.techniques: subset of ['single','subset','global','exhaustive'].
 * options.trustFlags: when true, flagged tiles are treated as certain hazards. Default false:
 *   flags are ignored (a player's flag may be wrong), so every result is guaranteed correct.
 *
 * Returns { safe, hazards, reasons }. `safe` lists unrevealed tiles proven safe (a flagged tile
 * here means the flag is wrong). `hazards` lists tiles proven to be hazards (it can include
 * tiles the player already flagged, confirming the flag). Deductions are chained: a reason may
 * rely on hazards or safe tiles proven by earlier reasons in the list. The view is not changed.
 */
export function deduce(view, { totalHazards, techniques = ALL_TECHNIQUES, trustFlags = false } = {}) {
  const { width, height } = view;
  const n = width * height;
  const total = Number.isInteger(totalHazards) ? totalHazards : view.hazardCount;
  const kind = new Uint8Array(n);
  const count = new Int8Array(n).fill(-1);
  const flagged = new Uint8Array(n);
  for (const cell of view.cells) {
    const i = cell.i;
    if (cell.state === 'revealed') {
      if (cell.hazard) kind[i] = HAZARD;
      else if (typeof cell.count === 'number') {
        kind[i] = CLUE;
        count[i] = cell.count;
      } else kind[i] = CLEAR;
    } else if (cell.state === 'flagged') {
      flagged[i] = 1;
      kind[i] = trustFlags ? HAZARD : UNKNOWN;
    } else kind[i] = UNKNOWN;
  }
  return deduceCore({ width, height, kind, count, flagged, total, techniques: new Set(techniques) });
}

function deduceCore({ width, height, kind, count, flagged, total, techniques }) {
  const n = width * height;
  const nbrs = neighbourTable(width, height);
  const safe = [];
  const hazards = [];
  const reasons = [];

  function mark(i, verdict, technique, from, text) {
    if (kind[i] !== UNKNOWN) return false;
    kind[i] = verdict === 'safe' ? SAFE : HAZARD;
    (verdict === 'safe' ? safe : hazards).push(i);
    let t = text;
    if (verdict === 'safe' && flagged[i]) t += ' The flag on this tile is wrong.';
    reasons.push({ index: i, verdict, technique, from, text: t });
    return true;
  }

  // Constraint for one clue: unknown neighbours and how many hazards they still hold.
  function constraintOf(c) {
    const unknown = [];
    let known = 0;
    let knownFlagged = 0;
    for (const j of nbrs[c]) {
      if (kind[j] === UNKNOWN) unknown.push(j);
      else if (kind[j] === HAZARD) {
        known++;
        if (flagged[j]) knownFlagged++;
      }
    }
    return { c, unknown, need: count[c] - known, known, knownFlagged };
  }

  function clueCells() {
    const list = [];
    for (let i = 0; i < n; i++) if (kind[i] === CLUE) list.push(i);
    return list;
  }

  function runSingles() {
    let progress = false;
    for (let c = 0; c < n; c++) {
      if (kind[c] !== CLUE) continue;
      const con = constraintOf(c);
      const u = con.unknown.length;
      if (u === 0 || con.need < 0 || con.need > u) continue;
      const num = count[c];
      if (con.need === 0) {
        let text;
        if (num === 0) text = 'This 0 has no hazards next to it, so all its hidden neighbours are safe.';
        else {
          const desc = con.knownFlagged === con.known ? 'marked' : 'known';
          text = `This ${num} already touches ${plural(con.known, `${desc} hazard`)}, so its other hidden neighbours are safe.`;
        }
        for (const j of con.unknown) if (mark(j, 'safe', 'single', [c], text)) progress = true;
      } else if (con.need === u) {
        let text;
        if (con.known === 0) {
          text =
            u === 1
              ? `This ${num} has only one hidden neighbour left, so that tile must be a hazard.`
              : `This ${num} has exactly ${plural(u, 'hidden neighbour')}, so they must all be hazards.`;
        } else {
          text = `This ${num} already touches ${plural(con.known, 'known hazard')} and needs ${word(con.need)} more. It has exactly ${plural(u, 'hidden neighbour')} left, so ${u === 1 ? 'that tile must be a hazard' : 'they must all be hazards'}.`;
        }
        for (const j of con.unknown) if (mark(j, 'hazard', 'single', [c], text)) progress = true;
      }
    }
    return progress;
  }

  function runSubset() {
    const cons = new Map();
    for (const c of clueCells()) {
      const con = constraintOf(c);
      if (con.unknown.length > 0 && con.need >= 0 && con.need <= con.unknown.length) cons.set(c, con);
    }
    let progress = false;
    for (const a of cons.values()) {
      const ax = a.c % width;
      const ay = (a.c - ax) / width;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (dx === 0 && dy === 0) continue;
          const bx = ax + dx;
          const by = ay + dy;
          if (bx < 0 || by < 0 || bx >= width || by >= height) continue;
          const b = cons.get(by * width + bx);
          if (!b || b.unknown.length <= a.unknown.length) continue;
          // Is every (still) unknown cell of A also an unknown cell of B?
          const bSet = new Set(b.unknown);
          if (!a.unknown.every((j) => bSet.has(j))) continue;
          const aSet = new Set(a.unknown);
          const diff = b.unknown.filter((j) => !aSet.has(j));
          const rest = b.need - a.need;
          const head = `Every hidden tile next to the ${count[a.c]} at ${where(a.c, width)} is also next to the ${count[b.c]} at ${where(b.c, width)}. The ${count[a.c]} needs exactly ${plural(a.need, 'more hazard', 'more hazards')} among those shared tiles`;
          if (rest === 0) {
            const text = `${head}, which is all the ${count[b.c]} still needs, so the ${count[b.c]}'s other hidden neighbours are safe.`;
            for (const j of diff) if (mark(j, 'safe', 'subset', [a.c, b.c], text)) progress = true;
          } else if (rest === diff.length) {
            const text = `${head}. The ${count[b.c]} still needs ${word(b.need)}, so its ${plural(diff.length, 'other hidden neighbour')} must ${diff.length === 1 ? 'be a hazard' : 'all be hazards'}.`;
            for (const j of diff) if (mark(j, 'hazard', 'subset', [a.c, b.c], text)) progress = true;
          }
        }
      }
    }
    return progress;
  }

  function runGlobalAndExhaustive() {
    const useGlobal = techniques.has('global');
    const useExhaustive = techniques.has('exhaustive');
    let knownHazards = 0;
    const unknown = [];
    for (let i = 0; i < n; i++) {
      if (kind[i] === HAZARD) knownHazards++;
      else if (kind[i] === UNKNOWN) unknown.push(i);
    }
    if (unknown.length === 0) return false;
    const left = total - knownHazards;
    if (!Number.isInteger(left) || left < 0 || left > unknown.length) return false; // inconsistent view

    if (useGlobal) {
      if (left === 0) {
        const text = `${total === 1 ? 'The only hazard is' : `All ${total} hazards are`} already accounted for, so every other hidden tile is safe.`;
        let progress = false;
        for (const i of unknown) if (mark(i, 'safe', 'global', [], text)) progress = true;
        return progress;
      }
      if (left === unknown.length) {
        const text = `There ${left === 1 ? 'is' : 'are'} ${plural(left, 'hazard')} left to find and exactly ${plural(left, 'hidden tile')} left, so ${left === 1 ? 'it must be a hazard' : 'they must all be hazards'}.`;
        let progress = false;
        for (const i of unknown) if (mark(i, 'hazard', 'global', [], text)) progress = true;
        return progress;
      }
    }
    if (!useExhaustive) return false;

    // Frontier = unknown cells next to at least one clue. Group them into components
    // that share clues; components can be solved independently.
    const clues = clueCells().filter((c) => nbrs[c].some((j) => kind[j] === UNKNOWN));
    const parent = new Int32Array(n).fill(-1);
    const find = (x) => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    };
    const cons = [];
    for (const c of clues) {
      const con = constraintOf(c);
      if (con.need < 0 || con.need > con.unknown.length) return false; // inconsistent view
      cons.push(con);
      for (const j of con.unknown) if (parent[j] === -1) parent[j] = j;
      for (let k = 1; k < con.unknown.length; k++) {
        const ra = find(con.unknown[0]);
        const rb = find(con.unknown[k]);
        if (ra !== rb) parent[rb] = ra;
      }
    }
    const compByRoot = new Map();
    let interior = 0;
    for (const i of unknown) {
      if (parent[i] === -1) {
        interior++;
        continue;
      }
      const r = find(i);
      let comp = compByRoot.get(r);
      if (!comp) {
        comp = { cells: [], cons: [] };
        compByRoot.set(r, comp);
      }
      comp.cells.push(i);
    }
    for (const con of cons) compByRoot.get(find(con.unknown[0])).cons.push(con);
    const comps = [...compByRoot.values()];

    for (const comp of comps) {
      comp.info = comp.cells.length <= EXHAUSTIVE_MAX_CELLS ? enumerate(comp) : null;
      if (comp.info === false) return false; // no consistent assignment: inconsistent view
      // Possible hazard totals for this component (a conservative range if not enumerated).
      comp.counts = new Uint8Array(comp.cells.length + 1);
      if (comp.info) for (const k of comp.info.keys()) comp.counts[k] = 1;
      else comp.counts.fill(1);
    }

    const conv = (a, b) => {
      const out = new Uint8Array(Math.min(left, a.length - 1 + b.length - 1) + 1);
      for (let i = 0; i < a.length; i++) {
        if (!a[i]) continue;
        for (let j = 0; j < b.length && i + j < out.length; j++) if (b[j]) out[i + j] = 1;
      }
      return out;
    };

    let progress = false;
    for (let ci = 0; ci < comps.length; ci++) {
      const comp = comps[ci];
      if (!comp.info) continue;
      let allowed = [...comp.info.keys()];
      let globalAllowed = allowed;
      if (useGlobal) {
        let others = Uint8Array.of(1);
        for (let cj = 0; cj < comps.length; cj++) if (cj !== ci) others = conv(others, comps[cj].counts);
        globalAllowed = allowed.filter((k) => {
          for (let s = 0; s < others.length; s++) {
            if (!others[s]) continue;
            const rest = left - k - s;
            if (rest >= 0 && rest <= interior) return true;
          }
          return false;
        });
        if (globalAllowed.length === 0) continue; // inconsistent; make no claims
      }
      const from = comp.cons.map((con) => con.c).sort((x, y) => x - y);
      for (let li = 0; li < comp.cells.length; li++) {
        const cell = comp.cells[li];
        const verdictFor = (ks) => {
          let canBeHazard = false;
          let canBeSafe = false;
          for (const k of ks) {
            const rec = comp.info.get(k);
            if (rec.hazard[li]) canBeHazard = true;
            if (rec.safe[li]) canBeSafe = true;
          }
          if (canBeHazard && !canBeSafe) return 'hazard';
          if (canBeSafe && !canBeHazard) return 'safe';
          return null;
        };
        let verdict = verdictFor(allowed);
        let technique = 'exhaustive';
        if (!verdict && useGlobal) {
          verdict = verdictFor(globalAllowed);
          technique = 'global';
        }
        if (!verdict) continue;
        const what = verdict === 'safe' ? 'safe' : 'a hazard';
        const text =
          technique === 'exhaustive'
            ? `Checking every possible way the hazards could sit around the nearby numbers, this tile is ${what} in every one of them, so it must be ${what}.`
            : `Checking every way the ${plural(left, 'remaining hazard')} could fit around the nearby numbers and the rest of the board, this tile is ${what} every time, so it must be ${what}.`;
        if (mark(cell, verdict, technique, from, text)) progress = true;
      }
    }

    // Components too big to enumerate whole: enumerate small local windows instead. Using only
    // some of the clues can only allow more arrangements, so anything certain in a window is
    // certain on the whole board. Each window has at most EXHAUSTIVE_MAX_CELLS cells.
    const conOf = new Map(cons.map((con) => [con.c, con]));
    for (const comp of comps) {
      if (comp.info) continue;
      for (const x of comp.cells) {
        if (kind[x] !== UNKNOWN) continue;
        const win = localWindow(x, conOf);
        if (!win) continue;
        const info = enumerate(win, EXHAUSTIVE_WINDOW_NODES);
        if (!info) continue;
        const from = win.cons.map((con) => con.c).sort((a, b) => a - b);
        win.cells.forEach((cell, li) => {
          let canBeHazard = false;
          let canBeSafe = false;
          for (const rec of info.values()) {
            if (rec.hazard[li]) canBeHazard = true;
            if (rec.safe[li]) canBeSafe = true;
          }
          if (canBeHazard === canBeSafe) return;
          const verdict = canBeHazard ? 'hazard' : 'safe';
          const what = verdict === 'safe' ? 'safe' : 'a hazard';
          const text = `Checking every possible way the hazards could sit around the nearby numbers, this tile is ${what} in every one of them, so it must be ${what}.`;
          if (mark(cell, verdict, 'exhaustive', from, text)) progress = true;
        });
      }
    }
    if (progress) return true;

    if (useGlobal && interior > 0) {
      let totals = Uint8Array.of(1);
      for (const comp of comps) totals = conv(totals, comp.counts);
      let min = Infinity;
      let max = -Infinity;
      for (let t = 0; t < totals.length; t++) {
        if (!totals[t]) continue;
        const rest = left - t;
        if (rest < 0 || rest > interior) continue;
        if (rest < min) min = rest;
        if (rest > max) max = rest;
      }
      let verdict = null;
      let text = '';
      if (min === 0 && max === 0) {
        verdict = 'safe';
        text = `Only ${plural(left, 'hazard')} ${left === 1 ? 'is' : 'are'} left to find, and the numbers show ${left === 1 ? 'it' : 'they'} must all be next to the cleared area. So the hidden tiles away from the numbers are safe.`;
      } else if (min === interior && max === interior) {
        verdict = 'hazard';
        text = `There ${left === 1 ? 'is' : 'are'} ${plural(left, 'hazard')} left. The tiles next to the numbers can hold at most ${left - interior} of them, so all ${interior} hidden tiles away from the numbers must be hazards.`;
      }
      if (verdict) {
        const from = clues.slice().sort((x, y) => x - y);
        for (const i of unknown) {
          if (parent[i] === -1 && mark(i, verdict, 'global', from, text)) progress = true;
        }
      }
    }
    return progress;
  }

  // Clues around x, grown outward (breadth first) while the window stays small.
  // Uses current knowledge, so constraints are rebuilt from the live `kind` array.
  function localWindow(x, conOf) {
    const cellSet = new Set();
    const chosen = [];
    const usedClues = new Set();
    const queue = nbrs[x].filter((c) => conOf.has(c));
    for (let q = 0; q < queue.length && chosen.length < 12; q++) {
      const c = queue[q];
      if (usedClues.has(c)) continue;
      usedClues.add(c);
      const con = constraintOf(c);
      if (con.unknown.length === 0) continue;
      const added = con.unknown.filter((j) => !cellSet.has(j));
      if (cellSet.size + added.length > EXHAUSTIVE_MAX_CELLS) continue;
      for (const j of added) cellSet.add(j);
      chosen.push(con);
      for (const j of con.unknown) for (const c2 of nbrs[j]) if (conOf.has(c2) && !usedClues.has(c2)) queue.push(c2);
    }
    if (chosen.length < 2 || !cellSet.has(x)) return null;
    return { cells: [...cellSet], cons: chosen };
  }

  // Enumerate every consistent hazard assignment of one component.
  // Returns Map(hazardTotal -> { hazard: Uint8Array, safe: Uint8Array }) where hazard[li] = 1 if
  // cell li is a hazard in some solution with that total; null if the node budget ran out;
  // false if there is no consistent assignment at all.
  function enumerate(comp, maxNodes = EXHAUSTIVE_MAX_NODES) {
    const size = comp.cells.length;
    const local = new Map(comp.cells.map((cell, li) => [cell, li]));
    const consCells = comp.cons.map((con) => con.unknown.map((j) => local.get(j)));
    const need = comp.cons.map((con) => con.need);
    const cellCons = Array.from({ length: size }, () => []);
    consCells.forEach((list, ci) => list.forEach((li) => cellCons[li].push(ci)));
    // Order cells so neighbours in the constraint graph are assigned together (better pruning).
    const order = [];
    const seen = new Uint8Array(size);
    for (let start = 0; start < size; start++) {
      if (seen[start]) continue;
      seen[start] = 1;
      const queue = [start];
      for (let q = 0; q < queue.length; q++) {
        const li = queue[q];
        order.push(li);
        for (const ci of cellCons[li]) {
          for (const lj of consCells[ci]) {
            if (!seen[lj]) {
              seen[lj] = 1;
              queue.push(lj);
            }
          }
        }
      }
    }
    const placed = new Int32Array(consCells.length);
    const open = Int32Array.from(consCells.map((l) => l.length));
    const assign = new Uint8Array(size);
    const results = new Map();
    let nodes = 0;
    let aborted = false;

    function step(depth, hz) {
      if (++nodes > maxNodes) {
        aborted = true;
        return;
      }
      if (depth === size) {
        let rec = results.get(hz);
        if (!rec) {
          rec = { hazard: new Uint8Array(size), safe: new Uint8Array(size) };
          results.set(hz, rec);
        }
        for (let li = 0; li < size; li++) {
          if (assign[li]) rec.hazard[li] = 1;
          else rec.safe[li] = 1;
        }
        return;
      }
      const li = order[depth];
      for (let v = 0; v <= 1; v++) {
        let ok = true;
        for (const ci of cellCons[li]) {
          const p = placed[ci] + v;
          const o = open[ci] - 1;
          if (p > need[ci] || p + o < need[ci]) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        for (const ci of cellCons[li]) {
          placed[ci] += v;
          open[ci] -= 1;
        }
        assign[li] = v;
        step(depth + 1, hz + v);
        for (const ci of cellCons[li]) {
          placed[ci] -= v;
          open[ci] += 1;
        }
        assign[li] = 0;
        if (aborted) return;
      }
    }
    step(0, 0);
    if (aborted) return null;
    if (results.size === 0) return false;
    return results;
  }

  const order = [];
  if (techniques.has('single')) order.push(runSingles);
  if (techniques.has('subset')) order.push(runSubset);
  if (techniques.has('global') || techniques.has('exhaustive')) order.push(runGlobalAndExhaustive);
  // Cheapest technique first; after any progress start again from the cheapest.
  let guard = 0;
  outer: while (guard++ < n + 5) {
    for (const run of order) {
      if (run()) continue outer;
    }
    break;
  }
  return { safe, hazards, reasons };
}

/**
 * Simulate a careful player who never guesses.
 *
 * The hazard list is used ONLY to work out what the game would display after a reveal
 * (the numbers on newly revealed tiles). Every decision comes from deduce() on the
 * player view. -> { solved, steps, revealed, stuckAt?: view, lostAt?: index }
 * `lostAt` is only ever set if deduce() were unsound (a bug); tests assert it never happens.
 */
export function canSolve({ width, height, hazards, firstIndex, techniques = ALL_TECHNIQUES }) {
  const n = width * height;
  const nbrs = neighbourTable(width, height);
  const isHazard = new Uint8Array(n);
  for (const h of hazards) isHazard[h] = 1;
  const total = hazards.length;
  const target = n - total;
  // 0 hidden, 1 flagged, 2 revealed
  const st = new Uint8Array(n);
  let revealed = 0;
  let steps = 0;

  // What the game displays: reveal one tile, flood-filling zeros (iteratively).
  function gameReveal(start) {
    const stack = [start];
    while (stack.length) {
      const i = stack.pop();
      if (st[i] === 2) continue;
      st[i] = 2;
      revealed++;
      let c = 0;
      for (const j of nbrs[i]) c += isHazard[j];
      if (c === 0) for (const j of nbrs[i]) if (st[j] === 0) stack.push(j);
    }
  }
  function displayedCount(i) {
    let c = 0;
    for (const j of nbrs[i]) c += isHazard[j];
    return c;
  }
  function buildView() {
    const cells = new Array(n);
    for (let i = 0; i < n; i++) {
      if (st[i] === 2) cells[i] = { i, state: 'revealed', count: displayedCount(i) };
      else cells[i] = { i, state: st[i] === 1 ? 'flagged' : 'hidden' };
    }
    return { width, height, hazardCount: total, cells };
  }

  if (isHazard[firstIndex]) return { solved: false, steps: 0, revealed: 0, lostAt: firstIndex };
  gameReveal(firstIndex);
  while (revealed < target) {
    const view = buildView();
    const d = deduce(view, { totalHazards: total, techniques, trustFlags: true });
    steps++;
    for (const h of d.hazards) if (st[h] === 0) st[h] = 1;
    let progressed = false;
    for (const s of d.safe) {
      if (st[s] === 2) continue;
      if (isHazard[s]) return { solved: false, steps, revealed, lostAt: s };
      gameReveal(s);
      progressed = true;
    }
    if (!progressed) return { solved: false, steps, revealed, stuckAt: view };
  }
  return { solved: true, steps, revealed };
}
