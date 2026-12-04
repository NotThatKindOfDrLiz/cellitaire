// Small DOM helpers. All text goes through textContent; never innerHTML with content.

export const $ = (id) => document.getElementById(id);

/** h('button', { class: 'x', onclick: fn, 'aria-label': '..' }, 'text', node, [nodes]) */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'hidden' || k === 'disabled' || k === 'checked' || k === 'selected') el[k] = Boolean(v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const SPRITES = 'assets/sprites.svg';
export function sprite(id, cls = '') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  if (cls) svg.setAttribute('class', cls);
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', `${SPRITES}#${id}`);
  svg.append(use);
  return svg;
}

let liveTimer = null;
/** Announce to screen readers via the assertive live region. */
export function announce(text) {
  const live = $('live');
  if (!live) return;
  live.textContent = '';
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => { live.textContent = text; }, 30);
}

export function setStatus(text) {
  const s = $('status');
  if (s) s.textContent = text;
}

/**
 * Fill a <dialog> with a retro window: title bar with close button, body, and action buttons.
 * Returns { body, actions }.
 */
export function windowDialog(dialog, { title, titleId, paper = false, bodyClass = '', onClose, closable = true }) {
  // closable: false = no × button and Escape does nothing (used for questions, which must be answered).
  const close = closable ? h('button', { type: 'button', class: 'close', 'aria-label': 'Close', text: '×' }) : null;
  close?.addEventListener('click', () => dialog.close());
  dialog.oncancel = closable ? null : (e) => e.preventDefault();
  dialog.onkeydown = closable ? null : (e) => { if (e.key === 'Escape') e.preventDefault(); };
  const body = h('div', { class: `dialog-body ${paper ? 'paper' : ''} ${bodyClass}`.trim() });
  const actions = h('div', { class: 'dialog-actions' });
  dialog.replaceChildren(
    h('div', { class: 'titlebar' }, h('h2', { id: titleId, text: title }), close),
    body,
    actions,
  );
  // A close event from the previous use of this dialog can arrive after it has been reopened; ignore it.
  dialog.onclose = onClose ? () => { if (!dialog.open) onClose(); } : null;
  return { body, actions, close };
}

export function openDialog(dialog) {
  if (!dialog.open) dialog.showModal();
}

export function formatTime(ms) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return m ? `${m} min ${s % 60} s` : `${s} s`;
}

export function dayNumber(date = new Date()) {
  return Math.floor((date.getTime() - date.getTimezoneOffset() * 60000) / 86400000);
}
