// Solver for the block-pushing puzzle: breadth-first search over pushes (fewest pushes),
// with the explorer's position normalised to the smallest reachable cell. Pure; no DOM.
// Used offline to check every level and set its par, and in the game for hints.
import { DIR_KEYS, DIRS, allOnPads, neighbour } from './puzzle.js';

const OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };

/** Cells from which a block can still reach some pad (computed by pulling blocks back from pads). */
export function liveCells(board) {
  const live = new Uint8Array(board.w * board.h);
  const open = (i) => i >= 0 && !board.walls[i] && i !== board.exit;
  const queue = [...board.padList];
  for (const p of queue) live[p] = 1;
  while (queue.length) {
    const c = queue.shift();
    for (const d of DIR_KEYS) {
      const from = neighbour(board, c, d);     // block was here, pulled towards c… reversed: block at c pulled away to `from`
      const stand = from >= 0 ? neighbour(board, from, d) : -1;
      if (open(from) && open(stand) && !live[from]) { live[from] = 1; queue.push(from); }
    }
  }
  return live;
}

/** Cells the explorer can walk to; returns { seen: Int32Array parent-dir map or -1, min }. */
function reach(board, blocks, start, exitOpen) {
  const n = board.w * board.h;
  const seen = new Int8Array(n).fill(-1);
  const isBlock = new Uint8Array(n);
  for (const b of blocks) isBlock[b] = 1;
  const q = [start];
  seen[start] = 4;
  let min = start;
  for (let k = 0; k < q.length; k++) {
    const c = q[k];
    if (c < min) min = c;
    for (let di = 0; di < 4; di++) {
      const t = neighbour(board, c, DIR_KEYS[di]);
      if (t < 0 || seen[t] !== -1 || board.walls[t] || isBlock[t]) continue;
      if (t === board.exit && !exitOpen) continue;
      seen[t] = di;
      q.push(t);
    }
  }
  return { seen, min };
}

function walkPath(board, seen, from, to) {
  const path = [];
  let c = to;
  while (c !== from) {
    const di = seen[c];
    if (di < 0 || di > 3) return null;
    const d = DIR_KEYS[di];
    path.push(d);
    c = neighbour(board, c, OPP[d]);
  }
  return path.reverse();
}

/**
 * Solve from a state. Returns { moves: string[], pushes } (fewest pushes), or null when
 * unsolvable, or { unknown: true } when maxStates is exceeded.
 */
export function solve(board, state, { maxStates = 400000 } = {}) {
  const live = liveCells(board);
  const keyOf = (blocks, pmin) => blocks.join(',') + '|' + pmin;
  const startBlocks = state.blocks.slice().sort((a, b) => a - b);
  if (startBlocks.some(b => !live[b] && !board.pads[b])) return null;

  const nodes = [{ blocks: startBlocks, player: state.player, parent: -1, walk: null, push: null }];
  const visited = new Set();
  const finish = (idx, exitWalk) => {
    const parts = [exitWalk];
    let pushes = 0;
    for (let i = idx; i > 0; i = nodes[i].parent) { parts.push([...nodes[i].walk, nodes[i].push]); pushes++; }
    return { moves: parts.reverse().flat(), pushes };
  };
  for (let k = 0; k < nodes.length; k++) {
    const node = nodes[k];
    const open = allOnPads(board, node.blocks);
    const r = reach(board, node.blocks, node.player, open);
    if (open && r.seen[board.exit] !== -1) return finish(k, walkPath(board, r.seen, node.player, board.exit));
    const key = keyOf(node.blocks, r.min);
    if (visited.has(key)) continue;
    visited.add(key);
    if (visited.size > maxStates) return { unknown: true };
    const isBlock = new Set(node.blocks);
    for (let bi = 0; bi < node.blocks.length; bi++) {
      const b = node.blocks[bi];
      for (const d of DIR_KEYS) {
        const stand = neighbour(board, b, OPP[d]);
        if (stand < 0 || r.seen[stand] === -1) continue;
        const to = neighbour(board, b, d);
        if (to < 0 || board.walls[to] || to === board.exit || isBlock.has(to) || !live[to]) continue;
        const blocks = node.blocks.slice();
        blocks[bi] = to;
        blocks.sort((a, c) => a - c);
        if (frozen(board, blocks, to)) continue;
        nodes.push({ blocks, player: b, parent: k, walk: walkPath(board, r.seen, node.player, stand), push: d });
      }
    }
  }
  return null;
}

/** Simple 2x2 deadlock: a square of walls/blocks containing a block that is not on a pad. */
function frozen(board, blocks, moved) {
  const isBlock = new Set(blocks);
  const solid = (i) => i >= 0 && (board.walls[i] || isBlock.has(i));
  for (const [dx, dy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
    const x = (moved % board.w) + dx, y = Math.floor(moved / board.w) + dy;
    if (x < 0 || y < 0 || x + 1 >= board.w || y + 1 >= board.h) continue;
    const sq = [y * board.w + x, y * board.w + x + 1, (y + 1) * board.w + x, (y + 1) * board.w + x + 1];
    if (sq.every(solid) && sq.some(i => isBlock.has(i) && !board.pads[i])) return true;
  }
  return false;
}

export { DIRS };
