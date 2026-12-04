// Small DOM helpers. All text goes through textContent; never innerHTML with content.

export const $ = (id) => document.getElementById(id);

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = fr(v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'hidden' || k === 'disabled' || k === 'checked') el[k] = Boolean(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(fr(String(c))));
  }
  return el;
}

/** French typography: narrow no-break space before ; : ! ? » and after «, so punctuation never starts a line. */
export function fr(text) {
  return String(text)
    .replace(/'/g, '\u2019')
    .replace(/[   ]+([;:!?»])/g, ' $1')
    .replace(/«[   ]*/g, '« ');
}

let liveTimer = null;
export function announce(text) {
  const live = $('live');
  if (!live) return;
  live.textContent = '';
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => { live.textContent = fr(text); }, 30);
}

/** Fill a dialog: header (title + optional tag + optional close), body and actions. */
export function frame(dialog, { title, tag, closable = true, onClose }) {
  const close = closable ? h('button', { type: 'button', 'aria-label': 'Fermer', text: '×' }) : null;
  close?.addEventListener('click', () => dialog.close());
  dialog.oncancel = closable ? null : (e) => e.preventDefault();
  dialog.onkeydown = closable ? null : (e) => { if (e.key === 'Escape') e.preventDefault(); };
  const titleId = `${dialog.id}-title`;
  const body = h('div', { class: 'dlg-body' });
  const actions = h('div', { class: 'dlg-actions' });
  dialog.setAttribute('aria-labelledby', titleId);
  dialog.replaceChildren(
    h('div', { class: 'dlg-head' }, h('div', {}, tag ? h('div', { class: 'tag', text: tag }) : null, h('h2', { id: titleId, text: title })), close),
    body, actions,
  );
  dialog.onclose = onClose ? () => { if (!dialog.open) onClose(); } : null;
  return { body, actions };
}

export function open(dialog) { if (!dialog.open) dialog.showModal(); }

export function dayNumber(date = new Date()) {
  return Math.floor((date.getTime() - date.getTimezoneOffset() * 60000) / 86400000);
}
