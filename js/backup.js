// Encrypted backup export and import, and the weekly reminder.
// A backup file holds the same encrypted record that is kept in Chrome, so it opens with the
// password (or recovery code) that was in use when it was made. Nothing in it is readable without one.

import { loadVault, saveVault, keepBackupCopy } from './store.js';
import { unlockWithPassword, unlockWithRecoveryCode, decryptJSON } from './crypto.js';
import { migrate, backupDue } from './model.js';
import { fileDate, formatStamp } from './dates.js';
import { el, openDialog, banner, removeBanner, toast } from './ui.js';
import { VERSION } from './version.js';

const FORMAT = 'docmanager-backup';

/**
 * Wrap the encrypted vault record as a backup file. Refuses anything that is not an encrypted record,
 * so a backup can never carry readable data.
 */
export function buildBackupFile(record, now = new Date()) {
  if (!record || !record.header || typeof record.ciphertext !== 'string' || !record.iv || 'tasks' in record || 'state' in record) {
    throw new Error('Only an encrypted record can be backed up');
  }
  return { format: FORMAT, formatVersion: 1, appVersion: VERSION, exportedAt: now.toISOString(), record };
}

/** Parse backup file text. Returns the backup object or throws. */
export function parseBackupText(text) {
  const parsed = JSON.parse(text);
  if (parsed?.format !== FORMAT || !parsed.record?.header || !parsed.record?.ciphertext) throw new Error('Not a DocManager backup');
  return parsed;
}

export async function exportBackup(app) {
  await app.save();
  const record = await loadVault();
  if (!record) return;
  const json = JSON.stringify(buildBackupFile(record));
  const name = `docmanager-backup-${fileDate()}.dmbak`;
  try {
    if (window.showSaveFilePicker) {
      const handle = await window.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: 'DocManager backup', accept: { 'application/octet-stream': ['.dmbak'] } }],
      });
      const w = await handle.createWritable();
      await w.write(json);
      await w.close();
    } else {
      const url = URL.createObjectURL(new Blob([json], { type: 'application/octet-stream' }));
      const a = el('a', { href: url, download: name });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return; // picker cancelled
    throw err;
  }
  app.state.settings.lastBackupAt = new Date().toISOString();
  app.changed({ list: false });
  removeBanner('backup');
  toast('Backup saved');
}

/** Ask for a .dmbak file. Resolves with the parsed backup, or null. */
export function pickBackupFile() {
  return new Promise((resolve) => {
    const input = el('input', { type: 'file', accept: '.dmbak,application/octet-stream,application/json', hidden: true });
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return resolve(null);
      try {
        resolve(parseBackupText(await file.text()));
      } catch {
        await openDialog({ title: 'Not a DocManager backup', body: 'That file is not a DocManager backup (.dmbak) or it is damaged.' });
        resolve(null);
      }
    });
    input.addEventListener('cancel', () => { input.remove(); resolve(null); });
    document.body.append(input);
    input.click();
  });
}

/**
 * Unlock a backup with its password or recovery code and replace the current data with it.
 * Returns { dk, header, state } on success, or null if cancelled.
 */
export async function restoreBackup(backup, { currentTaskCount = null } = {}) {
  const pw = el('input', { type: 'password', class: 'input', autocomplete: 'current-password' });
  const useCode = el('input', { type: 'checkbox' });
  const err = el('p', { class: 'error', role: 'alert' });
  const when = backup.exportedAt ? formatStamp(new Date(backup.exportedAt)) : 'an unknown date';
  const warn = currentTaskCount === null
    ? el('p', { text: 'This sets DocManager up from the backup.' })
    : el('p', { class: 'warning-box', text: `This replaces everything in DocManager now (${currentTaskCount} task${currentTaskCount === 1 ? '' : 's'}) with the backup. A copy of the current data is kept in Chrome first.` });
  const body = el('div', { class: 'dlg-body' },
    el('p', { text: `Backup made ${when}.` }),
    warn,
    el('label', {}, 'Password that was in use when the backup was made', pw),
    el('label', { class: 'check' }, useCode, 'Use the recovery code instead'),
    el('p', { class: 'hint', text: 'After restoring, that password and recovery code are the ones that unlock DocManager.' }),
    err,
  );
  useCode.addEventListener('change', () => {
    pw.type = useCode.checked ? 'text' : 'password';
    pw.previousSibling.textContent = useCode.checked ? 'Recovery code' : 'Password that was in use when the backup was made';
  });
  let result = null;
  const v = await openDialog({
    title: 'Restore from backup',
    body,
    buttons: [{ label: 'Cancel', value: false }, { label: 'Restore', value: true, kind: 'danger' }],
    onOpen: () => pw.focus(),
    validate: async () => {
      err.textContent = 'Checking…';
      try {
        const header = backup.record.header;
        const dk = useCode.checked ? await unlockWithRecoveryCode(header, pw.value) : await unlockWithPassword(header, pw.value);
        const raw = await decryptJSON(dk, backup.record);
        const { state } = migrate(raw);
        result = { dk, header, state };
        return true;
      } catch (e) {
        err.textContent = e.name === 'WrongSecretError' ? 'That password or code does not open this backup.' : `Could not restore: ${e.message}`;
        return false;
      }
    },
  });
  if (v !== true || !result) return null;
  const current = await loadVault();
  if (current) await keepBackupCopy(current, 'before restore');
  await saveVault(backup.record);
  return result;
}

export function checkBackupReminder(app) {
  if (!backupDue(app.state, new Date())) return;
  const s = app.state.settings;
  const text = s.lastBackupAt
    ? `Last backup was ${formatStamp(new Date(s.lastBackupAt))}. A fresh one protects you if Chrome's data is ever cleared.`
    : 'No backup yet. A backup protects your tasks if Chrome\'s data is ever cleared.';
  banner('backup', {
    text,
    kind: 'warn',
    actions: [{ label: 'Back up now', onClick: () => exportBackup(app).catch((e) => toast(`Backup failed: ${e.message}`)) }],
  });
}
