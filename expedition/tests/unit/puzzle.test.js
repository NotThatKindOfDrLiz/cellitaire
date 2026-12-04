import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel, move, isWon, cellAt } from '../../src/engine/puzzle.js';
import { solve, liveCells } from '../../src/engine/solver.js';

const L = ['#######', '#@ $ .#', '#    E#', '#######'];

test('parse finds explorer, block, pad and exit', () => {
  const { board, state } = parseLevel(L);
  assert.equal(board.w, 7); assert.equal(state.player, 8);
  assert.deepEqual(state.blocks, [10]); assert.deepEqual(board.padList, [12]); assert.equal(board.exit, 19);
});

test('rejects broken levels', () => {
  assert.throws(() => parseLevel(['###', '#@#', '###']), /no exit/);
  assert.throws(() => parseLevel(['#####', '#@$E#', '#####']), /no pads/);
  assert.throws(() => parseLevel(['######', '#@$.E#', '#..  #', '######']), /must match/);
  assert.throws(() => parseLevel(['#####', '#@x.E', '#####']), /unknown character/);
});

test('walls stop, blocks push, two blocks do not', () => {
  const { board, state } = parseLevel(L);
  assert.equal(move(board, state, 'up'), null);
  const s1 = move(board, state, 'right');
  assert.equal(s1.player, 9); assert.equal(s1.pushed, false);
  const s2 = move(board, s1, 'right');
  assert.equal(s2.pushed, true); assert.deepEqual(s2.blocks, [11]); assert.equal(s2.pushes, 1);
  const two = parseLevel(['#######', '#@$$.E#', '#   . #', '#######']);
  assert.equal(move(two.board, two.state, 'right'), null);
});

test('the exit is closed until every pad holds a block, then winning needs the explorer on it', () => {
  const { board, state } = parseLevel(L);
  let s = state;
  assert.equal(cellAt(board, s, board.exit), 'exit-closed');
  for (const d of ['right', 'right', 'right']) s = move(board, s, d);
  assert.deepEqual(s.blocks, [12]);
  assert.equal(cellAt(board, s, board.exit), 'exit-open');
  assert.equal(isWon(board, s), false);
  s = move(board, s, 'down'); s = move(board, s, 'right');
  assert.equal(isWon(board, s), true);
});

test('a block cannot be pushed into the exit, even when open', () => {
  const lv = parseLevel(['########', '#@ $*E #', '#    . #', '########']);
  // pushing the loose block right would hit the block-on-pad; pushing the * block right hits the exit
  let s = move(lv.board, lv.state, 'right');
  assert.equal(move(lv.board, s, 'right'), null);
});

test('solver finds the fewest pushes and its moves replay to a win', () => {
  const { board, state } = parseLevel(L);
  const sol = solve(board, state);
  assert.equal(sol.pushes, 2);
  let s = state;
  for (const d of sol.moves) { s = move(board, s, d); assert.ok(s, `illegal move ${d}`); }
  assert.ok(isWon(board, s));
});

test('solver reports unsolvable (block in a corner)', () => {
  const { board, state } = parseLevel(['#######', '#$  @.#', '#    E#', '#######']);
  assert.equal(solve(board, state), null);
});

test('live cells exclude corners away from pads', () => {
  const { board } = parseLevel(['#######', '#$  @.#', '#    E#', '#######']);
  const live = liveCells(board);
  assert.equal(live[8], 0); assert.equal(live[12], 1);
});

test('solver works from a mid-game state (hints)', () => {
  const { board, state } = parseLevel(L);
  const s = move(board, state, 'down');
  const sol = solve(board, s);
  let t = s; for (const d of sol.moves) t = move(board, t, d);
  assert.ok(isWon(board, t));
});
