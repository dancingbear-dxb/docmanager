// Start-up, lock screen, saving, auto-lock and updates.

import { VERSION } from './version.js';
import {
  createKeys, unlockWithPassword, unlockWithRecoveryCode, changePassword, encryptJSON, decryptJSON, passwordHint,
} from './crypto.js';
import { loadVault, saveVault, keepBackupCopy, requestPersistence } from './store.js';
import { defaultState, newTask, migrate, archiveSweep, pushUndo, applyUndo, addNoteLine, appendLog, isOpen } from './model.js';
import { renderTaskList } from './list.js';
import { renderHistory } from './history.js';
import { initDetail } from './detail.js';
import { initAlerts } from './alerts.js';
import { checkBackupReminder, pickBackupFile, restoreBackup } from './backup.js';
import { openSettings, applyTheme } from './settings.js';
import { newFromPasteDialog, activityDialog, shortcutsDialog, startOfDaySummary } from './tools.js';
import { dailyDriveCheck, restoreFromDriveAtLock } from './drive-ui.js';
import { initShortcuts } from './shortcuts.js';
import { el, $, toast, banner } from './ui.js';

const app = {
  state: null,
  dk: null,
  header: null,
  selectedId: null,
  view: 'tasks',
  listFilter: { filter: 'all', tag: '', query: '' },
  visibleIds: [],
  onSettingsChanged: [],
  get unlocked() { return !!this.dk && !!this.state; },
};
window.__docmanager = { version: VERSION }; // handy for checking the version in DevTools; holds no data

// ---------- saving ----------
let saveChain = Promise.resolve();
let saveTimer = null;

app.save = function save() {
  clearTimeout(saveTimer);
  saveTimer = null;
  const dk = app.dk;
  const header = app.header;
  const state = app.state;
  if (!dk || !state) return saveChain;
  saveChain = saveChain.then(async () => {
    const box = await encryptJSON(dk, state);
    await saveVault({ v: 1, header, iv: box.iv, ciphertext: box.ciphertext, savedAt: new Date().toISOString() });
  }).catch((err) => {
    console.error(err);
    banner('save-error', { text: `Could not save: ${err.message}. Your latest changes may not be stored.`, kind: 'alert' });
  });
  return saveChain;
};

/** Call after any change. Re-renders the list and saves a moment later. */
app.changed = function changed({ list = true, save = true } = {}) {
  if (!app.unlocked) return;
  if (list) app.renderLists();
  if (save) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(app.save, 400);
  }
};

app.renderLists = function renderLists() {
  if (!app.unlocked) return;
  if (app.view === 'tasks') renderTaskList(app);
  else renderHistory(app);
  const open = app.state.tasks.filter((t) => !t.completedAt).length;
  $('#count-open').textContent = open ? `(${open})` : '';
};

app.task = (id) => app.state?.tasks.find((t) => t.id === id) || null;

app.select = function select(id, opts = {}) {
  app.selectedId = id;
  const task = id ? app.task(id) : null;
  if (id && !task) app.selectedId = null;
  app.detail.show(task, opts);
  app.renderLists();
};

app.showView = function showView(view) {
  app.view = view;
  $('#tab-tasks').classList.toggle('active', view === 'tasks');
  $('#tab-tasks').setAttribute('aria-selected', String(view === 'tasks'));
  $('#tab-history').classList.toggle('active', view === 'history');
  $('#tab-history').setAttribute('aria-selected', String(view === 'history'));
  $('#view-tasks').hidden = view !== 'tasks';
  $('#view-history').hidden = view !== 'history';
  app.renderLists();
};

app.deleteTask = function deleteTask(id) {
  const task = app.task(id);
  if (!task) return;
  pushUndo(app.state, 'Delete', task);
  app.state.tasks = app.state.tasks.filter((t) => t.id !== id);
  app.select(null);
  app.changed();
  toast('Task deleted', 2200, { label: 'Undo', onClick: () => app.undo() });
};

/** Put back the last remembered task (Undo button or Ctrl+Z). */
app.undo = function undo() {
  if (!app.unlocked) return;
  app.detail.flush();
  const entry = applyUndo(app.state);
  if (!entry) { toast('Nothing to undo'); return; }
  const t = app.task(entry.id);
  app.showView(t && isOpen(t) ? 'tasks' : 'history');
  if (t && isOpen(t)) app.clearFilters({ render: false });
  app.select(entry.id);
  app.changed();
  toast(`Undone: ${entry.label}`);
};

app.setFilter = function setFilter(filter) {
  app.listFilter.filter = filter;
  app.showView('tasks');
};

app.clearFilters = function clearFilters({ render = true } = {}) {
  app.listFilter = { filter: 'all', tag: '', query: '' };
  $('#task-search').value = '';
  if (render) app.renderLists();
};

app.newTask = function newTaskAction(fields = {}) {
  const t = newTask(new Date(), app.state.settings, fields);
  app.state.tasks.push(t);
  app.clearFilters({ render: false });
  app.showView('tasks');
  app.select(t.id, { focusTitle: !fields.patient });
  app.changed();
  return t;
};

app.newFromPaste = async function newFromPaste() {
  const r = await newFromPasteDialog(app);
  if (!r) return;
  const t = app.newTask({ patient: r.patient });
  if (r.notesText.trim()) {
    for (const line of r.notesText.replace(/\r/g, '').split('\n')) addNoteLine(t, line);
    appendLog(t, 'pasted text added');
    app.select(t.id);
  }
  app.changed();
};

app.applyTextSize = function applyTextSize(scale) {
  const s = Number(scale) || 1;
  document.documentElement.style.setProperty('--text-scale', String(s));
  localStorage.setItem('dm.textSize', String(s)); // display preference only, so the lock screen matches
};

app.settingsChanged = function settingsChanged() {
  app.onSettingsChanged.forEach((fn) => fn());
  app.changed();
};

/** Switch to a restored backup's keys and data. */
app.adopt = function adopt({ dk, header, state }) {
  app.dk = dk;
  app.header = header;
  app.state = state;
  app.selectedId = null;
  app.detail.show(null);
  app.applyTextSize(state.settings.textSize);
  app.settingsChanged();
  app.save();
};

// ---------- lock screen ----------
const lockContent = () => $('#lock-content');

function showLockScreen() {
  $('#main').hidden = true;
  $('#lock').hidden = false;
}

function busy(button, text) {
  const old = button.textContent;
  button.disabled = true;
  button.textContent = text;
  return () => { button.disabled = false; button.textContent = old; };
}

function renderSetup() {
  const pw1 = el('input', { type: 'password', class: 'input', autocomplete: 'new-password', required: true });
  const pw2 = el('input', { type: 'password', class: 'input', autocomplete: 'new-password', required: true });
  const hint = el('p', { class: 'hint' });
  const err = el('p', { class: 'error', role: 'alert' });
  const go = el('button', { type: 'submit', class: 'btn primary', text: 'Create password' });
  pw1.addEventListener('input', () => { hint.textContent = passwordHint(pw1.value).text; });
  const form = el('form', {},
    el('h2', { text: 'Welcome' }),
    el('p', { text: 'Choose a password. It encrypts everything DocManager stores on this PC.' }),
    el('label', {}, 'Password', pw1),
    hint,
    el('label', {}, 'Password again', pw2),
    err,
    go,
    el('p', { class: 'muted' }, 'Chrome reset and starting again? ',
      el('button', { type: 'button', class: 'link', text: 'Restore from a backup file', onclick: restoreFromLock }),
      ' or ',
      el('button', { type: 'button', class: 'link', text: 'from Google Drive', onclick: restoreFromDriveLock })),
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!passwordHint(pw1.value).ok) { err.textContent = 'Please use at least 8 characters.'; return; }
    if (pw1.value !== pw2.value) { err.textContent = 'The two passwords don\'t match.'; return; }
    err.textContent = '';
    const done = busy(go, 'Setting up…');
    try {
      const { header, dk, recoveryCode } = await createKeys(pw1.value);
      app.header = header;
      app.dk = dk;
      app.state = defaultState();
      await app.save();
      requestPersistence();
      renderRecoveryCode(recoveryCode);
    } catch (ex) {
      err.textContent = `Setup failed: ${ex.message}`;
      done();
    }
  });
  lockContent().replaceChildren(form);
  pw1.focus();
}

function renderRecoveryCode(code) {
  const tick = el('input', { type: 'checkbox' });
  const go = el('button', { type: 'submit', class: 'btn primary', text: 'Continue', disabled: true });
  tick.addEventListener('change', () => { go.disabled = !tick.checked; });
  const copy = el('button', {
    type: 'button', class: 'btn small', text: 'Copy code',
    onclick: async () => { await navigator.clipboard.writeText(code).catch(() => {}); toast('Recovery code copied'); },
  });
  const form = el('form', {},
    el('h2', { text: 'Your recovery code' }),
    el('p', { text: 'If you ever forget your password, this code is the only other way in. Save it now somewhere safe away from this PC, such as a text file on your home server. It is shown only once.' }),
    el('div', { class: 'recovery-code', text: code }),
    el('div', { class: 'row-inline' }, copy),
    el('p', { class: 'warning-box', text: 'Without the password or this code, the data cannot be recovered by anyone.' }),
    el('label', { class: 'check' }, tick, 'I\'ve saved this somewhere safe'),
    go,
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    enterApp();
  });
  lockContent().replaceChildren(form);
}

function renderUnlock(record) {
  const pw = el('input', { type: 'password', class: 'input', autocomplete: 'current-password', required: true });
  const err = el('p', { class: 'error', role: 'alert' });
  const go = el('button', { type: 'submit', class: 'btn primary', text: 'Unlock' });
  const form = el('form', {},
    el('h2', { text: 'Unlock' }),
    el('label', {}, 'Password', pw),
    err,
    go,
    el('p', {}, el('button', { type: 'button', class: 'link', text: 'Forgot password? Use your recovery code', onclick: () => renderRecover(record) })),
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    const done = busy(go, 'Unlocking…');
    try {
      const dk = await unlockWithPassword(record.header, pw.value);
      await openVault(record, dk);
    } catch (ex) {
      err.textContent = ex.name === 'WrongSecretError' ? 'That password is not right.' : `Could not unlock: ${ex.message}`;
      pw.select();
      done();
    }
  });
  lockContent().replaceChildren(form);
  pw.focus();
}

function renderRecover(record) {
  const code = el('input', { class: 'input', autocomplete: 'off', spellcheck: 'false', placeholder: 'XXXX-XXXX-XXXX-XXXX-XXXX-XXXX' });
  const pw1 = el('input', { type: 'password', class: 'input', autocomplete: 'new-password' });
  const pw2 = el('input', { type: 'password', class: 'input', autocomplete: 'new-password' });
  const hint = el('p', { class: 'hint' });
  const err = el('p', { class: 'error', role: 'alert' });
  const go = el('button', { type: 'submit', class: 'btn primary', text: 'Set new password and unlock' });
  pw1.addEventListener('input', () => { hint.textContent = passwordHint(pw1.value).text; });
  const form = el('form', {},
    el('h2', { text: 'Use your recovery code' }),
    el('p', { text: 'Type the recovery code you saved, then choose a new password.' }),
    el('label', {}, 'Recovery code', code),
    el('label', {}, 'New password', pw1),
    hint,
    el('label', {}, 'New password again', pw2),
    err,
    go,
    el('p', {}, el('button', { type: 'button', class: 'link', text: 'Back to password', onclick: () => renderUnlock(record) })),
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!passwordHint(pw1.value).ok) { err.textContent = 'Please use at least 8 characters.'; return; }
    if (pw1.value !== pw2.value) { err.textContent = 'The two passwords don\'t match.'; return; }
    err.textContent = '';
    const done = busy(go, 'Checking…');
    try {
      const dk = await unlockWithRecoveryCode(record.header, code.value);
      const header = await changePassword(record.header, dk, pw1.value);
      await openVault({ ...record, header }, dk);
      await app.save();
      toast('New password set');
    } catch (ex) {
      err.textContent = ex.name === 'WrongSecretError' ? 'That recovery code is not right.' : `Could not unlock: ${ex.message}`;
      done();
    }
  });
  lockContent().replaceChildren(form);
  code.focus();
}

async function restoreFromLock() {
  const backup = await pickBackupFile();
  if (!backup) return;
  const result = await restoreBackup(backup);
  if (!result) return;
  app.dk = result.dk;
  app.header = result.header;
  app.state = result.state;
  enterApp();
  toast('Backup restored');
}

async function restoreFromDriveLock() {
  const result = await restoreFromDriveAtLock();
  if (!result) return;
  app.dk = result.dk;
  app.header = result.header;
  app.state = result.state;
  enterApp();
  toast('Restored from Google Drive');
}

async function openVault(record, dk) {
  const raw = await decryptJSON(dk, record);
  const { state, migrated } = migrate(raw);
  if (migrated) await keepBackupCopy(record, `before migration to schema ${state.schemaVersion}`);
  app.dk = dk;
  app.header = record.header;
  app.state = state;
  if (migrated) await app.save();
  enterApp();
}

function enterApp() {
  $('#lock').hidden = true;
  $('#main').hidden = false;
  lockContent().replaceChildren();
  app.applyTextSize(app.state.settings.textSize);
  app.onSettingsChanged.forEach((fn) => fn());
  archiveSweep(app.state, new Date());
  app.clearFilters({ render: false });
  app.showView('tasks');
  app.select(null);
  app.alerts.onUnlock();
  app.alerts.permissionBanner();
  startOfDaySummary(app);
  checkBackupReminder(app);
  dailyDriveCheck(app);
  lastActivity = Date.now();
  app.save();
}

app.lock = async function lock() {
  if (!app.unlocked) return;
  app.detail.flush();
  await app.save();
  app.alerts.onLock(app.state);
  app.state = null;
  app.dk = null;
  app.selectedId = null;
  app.detail.show(null);
  document.querySelectorAll('dialog').forEach((d) => d.close());
  document.querySelectorAll('#banners .banner').forEach((b) => b.remove());
  if (updateWaiting) { location.reload(); return; }
  showLockScreen();
  const record = await loadVault();
  renderUnlock(record);
};

// ---------- idle auto-lock ----------
let lastActivity = Date.now();
const touch = () => { lastActivity = Date.now(); };
for (const ev of ['pointerdown', 'keydown', 'wheel', 'mousemove', 'touchstart']) {
  window.addEventListener(ev, touch, { passive: true, capture: true });
}
setInterval(() => {
  if (!app.unlocked) return;
  const minutes = app.state.settings.autoLockMinutes || 5;
  if (Date.now() - lastActivity > minutes * 60000) app.lock();
}, 15000);

// Save straight away when the window is hidden or closed.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && app.unlocked) { app.detail.flush(); app.save(); }
});
window.addEventListener('pagehide', () => { if (app.unlocked) { app.detail.flush(); app.save(); } });

// Keep "Today/Tomorrow" and overdue marks fresh.
setInterval(() => { if (app.unlocked) { app.renderLists(); app.detail.refresh(); } }, 60000);
// The daily Google Drive backup (runs once a day, only if turned on).
setInterval(() => dailyDriveCheck(app), 60 * 60 * 1000);

// ---------- updates ----------
let updateWaiting = false;

function setupUpdates() {
  const last = localStorage.getItem('dm.version');
  if (last && last !== VERSION) setTimeout(() => toast(`Updated to version ${VERSION}`, 4000), 300);
  localStorage.setItem('dm.version', VERSION);
  if (!('serviceWorker' in navigator)) return;
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    reg.update().catch(() => {});
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  }).catch((err) => console.warn('Service worker not registered', err));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; } // first install, nothing to reload
    if (app.unlocked) {
      updateWaiting = true;
      banner('update', {
        text: 'A DocManager update is ready. It loads the next time DocManager locks or opens.',
        kind: 'info',
        actions: [{ label: 'Lock and update now', onClick: () => app.lock() }],
      });
    } else {
      location.reload();
    }
  });
}

// ---------- wiring ----------
function wire() {
  app.detail = initDetail(app);
  app.alerts = initAlerts(app);
  $('#btn-new').addEventListener('click', () => app.newTask());
  $('#btn-paste').addEventListener('click', () => app.newFromPaste());
  $('#task-search').addEventListener('input', (e) => { app.listFilter.query = e.target.value; app.renderLists(); });
  $('#tag-filter').addEventListener('change', (e) => { app.listFilter.tag = e.target.value; app.renderLists(); });
  $('#btn-activity').addEventListener('click', () => activityDialog(app));
  $('#btn-help').addEventListener('click', () => shortcutsDialog());
  initShortcuts(app);
  $('#tab-tasks').addEventListener('click', () => app.showView('tasks'));
  $('#tab-history').addEventListener('click', () => app.showView('history'));
  $('#history-search').addEventListener('input', () => renderHistory(app));
  $('#btn-lock').addEventListener('click', () => app.lock());
  $('#btn-settings').addEventListener('click', () => openSettings(app));

  // Resizable left panel
  const resizer = $('#resizer');
  const left = $('#left');
  const savedWidth = localStorage.getItem('dm.leftWidth');
  if (savedWidth) left.style.width = savedWidth;
  resizer.addEventListener('pointerdown', (e) => {
    resizer.setPointerCapture(e.pointerId);
    resizer.classList.add('dragging');
    const move = (ev) => { left.style.width = `${Math.max(220, ev.clientX - left.getBoundingClientRect().left)}px`; };
    const up = () => {
      resizer.classList.remove('dragging');
      resizer.removeEventListener('pointermove', move);
      localStorage.setItem('dm.leftWidth', left.style.width);
    };
    resizer.addEventListener('pointermove', move);
    resizer.addEventListener('pointerup', up, { once: true });
  });
  resizer.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const w = left.getBoundingClientRect().width + (e.key === 'ArrowRight' ? 24 : -24);
    left.style.width = `${Math.max(220, w)}px`;
    localStorage.setItem('dm.leftWidth', left.style.width);
  });
}

async function start() {
  app.applyTextSize(localStorage.getItem('dm.textSize') || 1);
  applyTheme(localStorage.getItem('dm.theme') || 'light');
  wire();
  setupUpdates();
  if (!window.crypto?.subtle || !window.indexedDB) {
    lockContent().replaceChildren(el('p', { class: 'error', text: 'This browser can\'t run DocManager. Please open it in Google Chrome.' }));
    return;
  }
  const record = await loadVault();
  if (record) renderUnlock(record);
  else renderSetup();
}

start().catch((err) => {
  console.error(err);
  lockContent().replaceChildren(el('p', { class: 'error', text: `DocManager could not start: ${err.message}` }));
});
