// Small UI helpers: element builder, dialogs, toasts and banners.

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

export const $ = (sel, root = document) => root.querySelector(sel);

let toastTimer = null;
/** Brief message at the bottom. With `action` ({ label, onClick }) it shows a button (used for Undo) and stays longer. */
export function toast(message, ms = 2200, action = null) {
  const t = $('#toast');
  t.replaceChildren(el('span', { text: message }));
  if (action) {
    t.append(el('button', {
      type: 'button', class: 'btn small toast-btn', text: action.label,
      onclick: () => { t.classList.remove('show'); action.onClick(); },
    }));
    ms = Math.max(ms, 7000);
  }
  t.classList.toggle('has-action', !!action);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

/**
 * Show a modal dialog. `body` is a Node or a string.
 * buttons: [{ label, value, kind: 'primary'|'danger'|'' }]. Resolves with the chosen value (null on Escape).
 * `onOpen(dialog)` can focus a field; `validate(value)` can return false to keep the dialog open.
 */
export function openDialog({ title, body, buttons = [{ label: 'OK', value: true, kind: 'primary' }], onOpen, validate, wide = false }) {
  return new Promise((resolve) => {
    const dlg = el('dialog', { class: `dm-dialog${wide ? ' wide' : ''}`, 'aria-labelledby': 'dlg-title' });
    const form = el('form', { method: 'dialog' });
    form.append(el('h2', { id: 'dlg-title', text: title }));
    const content = el('div', { class: 'dlg-body' });
    if (typeof body === 'string') content.append(el('p', { text: body }));
    else if (body) content.append(body);
    form.append(content);
    const row = el('div', { class: 'dlg-buttons' });
    let chosen = null;
    for (const b of buttons) {
      const btn = el('button', { type: 'submit', class: `btn ${b.kind || ''}`, value: String(b.value), text: b.label });
      btn.addEventListener('click', () => { chosen = b.value; });
      row.append(btn);
    }
    form.append(row);
    form.addEventListener('submit', async (e) => {
      if (validate && chosen !== null && chosen !== false && chosen !== 'cancel') {
        e.preventDefault();
        const ok = await validate(chosen, dlg);
        if (ok === false) return;
        dlg.close();
      }
    });
    dlg.append(form);
    dlg.addEventListener('close', () => {
      dlg.remove();
      resolve(chosen);
    });
    dlg.addEventListener('cancel', () => { chosen = null; });
    document.body.append(dlg);
    dlg.showModal();
    if (onOpen) onOpen(dlg);
  });
}

export async function confirmDialog(title, text, { okLabel = 'OK', danger = false } = {}) {
  const v = await openDialog({
    title,
    body: text,
    buttons: [
      { label: 'Cancel', value: false },
      { label: okLabel, value: true, kind: danger ? 'danger' : 'primary' },
    ],
  });
  return v === true;
}

/**
 * A banner in the strip under the top bar. Same id replaces the old one.
 * actions: [{ label, onClick }]. Returns a function that removes the banner.
 */
export function banner(id, { text, kind = 'info', actions = [], dismissible = true, container = '#banners' }) {
  const host = $(container);
  if (!host) return () => {};
  const old = host.querySelector(`[data-banner="${id}"]`);
  if (old) old.remove();
  const b = el('div', { class: `banner ${kind}`, role: kind === 'alert' ? 'alert' : 'status', dataset: { banner: id } });
  b.append(el('span', { class: 'banner-text', text }));
  const remove = () => b.remove();
  for (const a of actions) b.append(el('button', { type: 'button', class: 'btn small', text: a.label, onclick: () => a.onClick(remove) }));
  if (dismissible) b.append(el('button', { type: 'button', class: 'btn small ghost', 'aria-label': 'Dismiss', text: '✕', onclick: remove }));
  host.append(b);
  return remove;
}

export function removeBanner(id, container = '#banners') {
  document.querySelector(`${container} [data-banner="${id}"]`)?.remove();
}
