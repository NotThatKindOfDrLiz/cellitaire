// Block-pushing puzzle: pure, immutable state. No DOM.
//
// Level text (one string per row):
//   '#' wall   ' ' or '-' floor   '.' pad   '$' block   '*' block on pad
//   '@' explorer   '+' explorer on pad   'E' exit (opens once every pad holds a block)
//
// A level is won when every pad holds a block and the explorer steps onto the exit.

export const DIRS = {
  up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0],
};
export const DIR_KEYS = /** @type {const} */ (['up', 'down', 'left', 'right']);

export function parseLevel(rows) {
  if (!Array.isArray(rows) || rows.length < 3) throw new Error('level: need at least 3 rows');
  const h = rows.length;
  const w = Math.max(...rows.map(r => r.length));
  const walls = new Uint8Array(w * h);
  const pads = [];
  const blocks = [];
  let player = -1, exit = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = rows[y][x] ?? ' ';
      const i = y * w + x;
      switch (c) {
        case '#': walls[i] = 1; break;
        case ' ': case '-': break;
        case '.': pads.push(i); break;
        case '$': blocks.push(i); break;
        case '*': pads.push(i); blocks.push(i); break;
        case '@': if (player >= 0) throw new Error('level: two explorers'); player = i; break;
        case '+': if (player >= 0) throw new Error('level: two explorers'); player = i; pads.push(i); break;
        case 'E': if (exit >= 0) throw new Error('level: two exits'); exit = i; break;
        default: throw new Error(`level: unknown character ${JSON.stringify(c)}`);
      }
    }
  }
  if (player < 0) throw new Error('level: no explorer');
  if (exit < 0) throw new Error('level: no exit');
  if (pads.length === 0) throw new Error('level: no pads');
  if (pads.length !== blocks.length) throw new Error('level: pads and blocks must match');
  const board = { w, h, walls, pads: Uint8Array.from({ length: w * h }, (_, i) => pads.includes(i) ? 1 : 0), padList: pads.slice().sort((a, b) => a - b), exit };
  return { board, state: { player, blocks: blocks.slice().sort((a, b) => a - b), moves: 0, pushes: 0 } };
}

export function allOnPads(board, blocks) {
  return blocks.every(b => board.pads[b] === 1);
}

export function isWon(board, state) {
  return state.player === board.exit && allOnPads(board, state.blocks);
}

/** The exit counts as a wall until every pad is covered. */
function blocked(board, blocks, i, forBlock) {
  if (board.walls[i]) return true;
  if (i === board.exit) return forBlock || !allOnPads(board, blocks);
  return false;
}

function step(board, i, dir) {
  const [dx, dy] = DIRS[dir];
  const x = (i % board.w) + dx, y = Math.floor(i / board.w) + dy;
  if (x < 0 || y < 0 || x >= board.w || y >= board.h) return -1;
  return y * board.w + x;
}

/**
 * Try to move. Returns the new state, or null if the move is impossible.
 * The result carries `pushed: true` when a block moved.
 */
export function move(board, state, dir) {
  if (!DIRS[dir]) throw new Error(`unknown direction ${dir}`);
  const to = step(board, state.player, dir);
  if (to < 0 || blocked(board, state.blocks, to, false)) return null;
  const bi = state.blocks.indexOf(to);
  if (bi < 0) return { player: to, blocks: state.blocks, moves: state.moves + 1, pushes: state.pushes, pushed: false };
  const beyond = step(board, to, dir);
  if (beyond < 0 || blocked(board, state.blocks, beyond, true) || state.blocks.includes(beyond)) return null;
  const blocks = state.blocks.slice();
  blocks[bi] = beyond;
  blocks.sort((a, b) => a - b);
  return { player: to, blocks, moves: state.moves + 1, pushes: state.pushes + 1, pushed: true };
}

export function cellAt(board, state, i) {
  if (board.walls[i]) return 'wall';
  if (i === board.exit) return allOnPads(board, state.blocks) ? 'exit-open' : 'exit-closed';
  const block = state.blocks.includes(i);
  const pad = board.pads[i] === 1;
  if (block) return pad ? 'block-on-pad' : 'block';
  if (pad) return 'pad';
  return 'floor';
}

export { step as neighbour };
