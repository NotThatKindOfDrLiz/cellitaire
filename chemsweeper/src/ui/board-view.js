// Board rendering and input (mouse, touch, pen, keyboard). Talks to the app only via callbacks.
import { h, sprite } from './dom.js';

const LONG_PRESS_MS = 430;
const MOVE_CANCEL_PX = 10;

export function createBoardView(root, { onAction, onProbe, getMode, isProbing, isBlocked }) {
  let width = 0, height = 0, tiles = [], cellsCache = [], focusIndex = 0;
  let press = null; // active pointer press
  let hintCells = [];

  function build(w, hgt) {
    width = w; height = hgt;
    root.style.setProperty('--cols', String(w));
    root.setAttribute('aria-rowcount', String(hgt));
    root.setAttribute('aria-colcount', String(w));
    const rows = [];
    tiles = [];
    for (let y = 0; y < hgt; y++) {
      const row = h('div', { role: 'row', 'aria-rowindex': y + 1 });
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const t = h('button', {
          type: 'button', class: 'tile', role: 'gridcell', tabindex: '-1',
          'aria-colindex': x + 1, dataset: { i: String(i) },
        });
        tiles.push(t);
        row.append(t);
      }
      rows.push(row);
    }
    root.replaceChildren(...rows);
    cellsCache = new Array(w * hgt).fill(null);
    focusIndex = Math.min(focusIndex, w * hgt - 1);
    if (focusIndex < 0) focusIndex = 0;
    tiles[focusIndex].tabIndex = 0;
  }

  function label(cell, x, y) {
    const pos = `Row ${y + 1}, column ${x + 1}`;
    if (cell.state === 'flagged') return `${pos}: marked as a hazard${cell.wrongFlag ? ' (incorrect marker)' : ''}`;
    if (cell.state === 'hidden') return cell.hazard ? `${pos}: hazard` : `${pos}: hidden`;
    if (cell.hazard) return `${pos}: hazard${cell.exploded ? ', triggered' : ''}`;
    if (!cell.count) return `${pos}: clear`;
    // Starts with the visible digit so the accessible name contains the visible text.
    return `${cell.count}: ${cell.count} adjacent hazard${cell.count === 1 ? '' : 's'}, ${pos.toLowerCase()}`;
  }

  function cellKey(c) {
    return `${c.state}|${c.count ?? ''}|${c.hazard ? 1 : 0}|${c.exploded ? 1 : 0}|${c.wrongFlag ? 1 : 0}`;
  }

  /** Update tiles from a player view. Only touched tiles are rewritten. */
  function render(view) {
    if (view.width !== width || view.height !== height || tiles.length !== view.cells.length) build(view.width, view.height);
    view.cells.forEach((c, i) => {
      const key = cellKey(c);
      if (cellsCache[i] === key) return;
      cellsCache[i] = key;
      const t = tiles[i];
      const x = i % width, y = Math.floor(i / width);
      t.className = 'tile';
      t.replaceChildren();
      if (c.state === 'revealed' || (c.hazard && c.state !== 'flagged')) t.classList.add('open');
      if (c.state === 'flagged') t.append(sprite('marker'));
      else if (c.hazard) t.append(sprite('hazard'));
      else if (c.state === 'revealed' && c.count) { t.textContent = String(c.count); t.classList.add(`n${c.count}`); }
      if (c.exploded) t.classList.add('exploded');
      if (c.wrongFlag) t.classList.add('wrong-flag');
      t.setAttribute('aria-label', label(c, x, y));
    });
    hintCells.forEach(([i, cls]) => tiles[i]?.classList.add(cls));
  }

  function setHint(index, clues = []) {
    clearHint();
    if (index == null) return;
    hintCells = [[index, 'hint'], ...clues.map(c => [c, 'hint-clue'])];
    hintCells.forEach(([i, cls]) => tiles[i]?.classList.add(cls));
  }
  function clearHint() {
    hintCells.forEach(([i, cls]) => tiles[i]?.classList.remove(cls));
    hintCells = [];
  }

  function moveFocus(i, { focus = true } = {}) {
    if (i < 0 || i >= tiles.length) return;
    tiles[focusIndex] && (tiles[focusIndex].tabIndex = -1);
    focusIndex = i;
    tiles[i].tabIndex = 0;
    if (focus) tiles[i].focus({ preventScroll: false });
  }

  function primary(i) {
    if (isBlocked()) return;
    if (isProbing()) { onProbe(i); return; }
    const state = cellState(i);
    if (state === 'revealed') { onAction({ type: 'chord', index: i }); return; }
    if (getMode() === 'flag') onAction({ type: 'flag', index: i });
    else if (state !== 'flagged') onAction({ type: 'reveal', index: i });
  }
  function secondary(i) {
    if (isBlocked()) return;
    if (isProbing()) return;
    const state = cellState(i);
    if (state === 'revealed') { onAction({ type: 'chord', index: i }); return; }
    if (getMode() === 'flag') { if (state !== 'flagged') onAction({ type: 'reveal', index: i }); }
    else onAction({ type: 'flag', index: i });
  }
  function cellState(i) {
    const key = cellsCache[i] || 'hidden';
    return key.split('|')[0];
  }

  const indexOf = (target) => {
    const t = target.closest?.('.tile');
    return t ? Number(t.dataset.i) : -1;
  };

  root.addEventListener('contextmenu', (e) => { if (indexOf(e.target) >= 0) e.preventDefault(); });

  root.addEventListener('pointerdown', (e) => {
    const i = indexOf(e.target);
    if (i < 0) return;
    if (e.pointerType === 'mouse') {
      if (e.button === 0) press = { i, mouse: true, button: 0 };
      else if (e.button === 1) { e.preventDefault(); press = { i, mouse: true, button: 1 }; }
      else if (e.button === 2) { moveFocus(i, { focus: false }); secondary(i); press = null; }
      return;
    }
    // touch / pen: long press flags, tap reveals; moving cancels (it was a scroll/pan)
    press = { i, x: e.clientX, y: e.clientY, long: false, timer: null, pointerId: e.pointerId };
    press.timer = setTimeout(() => {
      if (!press || press.i !== i) return;
      press.long = true;
      moveFocus(i, { focus: false });
      if (navigator.vibrate) { try { navigator.vibrate(15); } catch { /* ignore */ } }
      secondary(i);
    }, LONG_PRESS_MS);
  });
  root.addEventListener('pointermove', (e) => {
    if (!press || press.mouse) return;
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > MOVE_CANCEL_PX) { clearTimeout(press.timer); press = null; }
  });
  const cancel = () => { if (press?.timer) clearTimeout(press.timer); press = null; };
  root.addEventListener('pointercancel', cancel);
  root.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'mouse') cancel(); });
  root.addEventListener('pointerup', (e) => {
    if (!press) return;
    const i = indexOf(e.target);
    const p = press; press = null;
    if (p.timer) clearTimeout(p.timer);
    if (p.mouse) {
      if (i !== p.i) return;
      moveFocus(i, { focus: false });
      if (p.button === 1) { if (cellState(i) === 'revealed') onAction({ type: 'chord', index: i }); return; }
      primary(i);
      return;
    }
    if (p.long || i !== p.i) return;
    moveFocus(i, { focus: false });
    primary(i);
  });
  // Keyboard-generated clicks (Enter/Space on a focused button) are handled in keydown instead.
  root.addEventListener('click', (e) => { if (e.detail === 0) e.preventDefault(); });

  root.addEventListener('keydown', (e) => {
    const i = indexOf(e.target);
    if (i < 0) return;
    const x = i % width, y = Math.floor(i / width);
    let next = null;
    switch (e.key) {
      case 'ArrowRight': next = x < width - 1 ? i + 1 : i; break;
      case 'ArrowLeft': next = x > 0 ? i - 1 : i; break;
      case 'ArrowDown': next = y < height - 1 ? i + width : i; break;
      case 'ArrowUp': next = y > 0 ? i - width : i; break;
      case 'Home': next = e.ctrlKey ? 0 : y * width; break;
      case 'End': next = e.ctrlKey ? tiles.length - 1 : y * width + width - 1; break;
      case 'PageDown': next = Math.min(tiles.length - 1, i + width * 5); break;
      case 'PageUp': next = Math.max(0, i - width * 5); break;
      case 'Enter': case ' ': e.preventDefault(); primary(i); return;
      case 'f': case 'F': e.preventDefault(); if (!isBlocked() && !isProbing()) onAction({ type: 'flag', index: i }); return;
      case 'c': case 'C': e.preventDefault(); if (!isBlocked()) onAction({ type: 'chord', index: i }); return;
      default: return;
    }
    e.preventDefault();
    moveFocus(next);
  });

  return {
    render,
    setHint,
    clearHint,
    focusTile: (i = focusIndex) => moveFocus(i),
    get focusIndex() { return focusIndex; },
    tileEl: (i) => tiles[i],
  };
}
