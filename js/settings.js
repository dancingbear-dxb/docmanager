// Settings: text size, auto-lock, archive days, default due time, notifications, password, backup.

import { el, openDialog, toast } from './ui.js';
import { unlockWithPassword, changePassword, passwordHint } from './crypto.js';
import { exportBackup, pickBackupFile, restoreBackup } from './backup.js';
import { formatStamp } from './dates.js';
import { VERSION } from './version.js';

export async function openSettings(app) {
  const s = app.state.settings;
  const size = el('input', { type: 'range', min: '0.9', max: '1.8', step: '0.05', value: String(s.textSize) });
  const sizeOut = el('span', { class: 'muted', text: `${Math.round(s.textSize * 100)}%` });
  size.addEventListener('input', () => {
    sizeOut.textContent = `${Math.round(Number(size.value) * 100)}%`;
    app.applyTextSize(Number(size.value));
  });
  const lockMin = el('input', { type: 'number', class: 'input', min: '1', max: '120', value: String(s.autoLockMinutes) });
  const archive = el('input', { type: 'number', class: 'input', min: '1', max: '365', value: String(s.archiveAfterDays) });
  const dueTime = el('input', { type: 'time', class: 'input', value: s.defaultDueTime });
  const dueDays = el('input', { type: 'number', class: 'input', min: '0', max: '30', value: String(s.defaultDueWorkingDays) });

  const notifyState = el('span', { class: 'muted' });
  const showNotify = () => {
    const p = 'Notification' in window ? Notification.permission : 'unsupported';
    notifyState.textContent = { granted: 'On', denied: 'Blocked in Chrome (click the padlock or tune icon by the address to allow)', default: 'Not turned on yet', unsupported: 'Not available' }[p];
  };
  showNotify();
  const notifyBtn = el('button', { type: 'button', class: 'btn small', text: 'Turn on', onclick: async () => { await app.alerts.requestPermission(); showNotify(); } });
  const testBtn = el('button', {
    type: 'button', class: 'btn small', text: 'Send a test',
    onclick: () => { app.alerts.notify('DocManager test', 'Notifications are working.'); toast('Test sent'); },
  });

  const last = s.lastBackupAt ? formatStamp(new Date(s.lastBackupAt)) : 'never';
  const backupInfo = el('span', { class: 'muted', text: `Last backup: ${last}` });

  const body = el('div', { class: 'dlg-body' },
    el('h3', { text: 'Display' }),
    el('label', {}, el('span', {}, 'Text size ', sizeOut), size),
    el('h3', { text: 'Tasks' }),
    el('div', { class: 'settings-grid' },
      el('label', {}, 'Default due: working days ahead', dueDays),
      el('label', {}, 'Default due time', dueTime),
      el('label', {}, 'Move to Archived after (days)', archive),
      el('label', {}, 'Lock after idle (minutes)', lockMin),
    ),
    el('h3', { text: 'Windows notifications' }),
    el('div', { class: 'row-inline' }, notifyState, notifyBtn, testBtn),
    el('h3', { text: 'Backup' }),
    el('div', { class: 'row-inline' },
      backupInfo,
      el('button', { type: 'button', class: 'btn small', text: 'Back up now', onclick: () => exportBackup(app).catch((e) => toast(`Backup failed: ${e.message}`)) }),
      el('button', { type: 'button', class: 'btn small', text: 'Restore from backup…', onclick: () => restoreFlow(app) }),
    ),
    el('h3', { text: 'Password' }),
    el('div', { class: 'row-inline' },
      el('button', { type: 'button', class: 'btn small', text: 'Change password…', onclick: () => changePasswordFlow(app) }),
    ),
    el('p', { class: 'muted', text: `DocManager version ${VERSION}. Your data is stored encrypted in Chrome on this PC only.` }),
  );

  const before = s.textSize;
  const v = await openDialog({
    title: 'Settings',
    wide: true,
    body,
    buttons: [{ label: 'Cancel', value: false }, { label: 'Save settings', value: true, kind: 'primary' }],
  });
  if (v !== true) {
    app.applyTextSize(before);
    return;
  }
  const clamp = (x, lo, hi, dflt) => (Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : dflt);
  s.textSize = clamp(Number(size.value), 0.9, 1.8, 1);
  s.autoLockMinutes = clamp(Math.round(Number(lockMin.value)), 1, 120, 5);
  s.archiveAfterDays = clamp(Math.round(Number(archive.value)), 1, 365, 14);
  s.defaultDueWorkingDays = clamp(Math.round(Number(dueDays.value)), 0, 30, 2);
  if (/^\d{2}:\d{2}$/.test(dueTime.value)) s.defaultDueTime = dueTime.value;
  app.applyTextSize(s.textSize);
  app.settingsChanged();
  toast('Settings saved');
}

async function restoreFlow(app) {
  const backup = await pickBackupFile();
  if (!backup) return;
  const result = await restoreBackup(backup, { currentTaskCount: app.state.tasks.length });
  if (!result) return;
  app.adopt(result);
  document.querySelectorAll('dialog').forEach((d) => d.close());
  toast('Backup restored');
}

async function changePasswordFlow(app) {
  const cur = el('input', { type: 'password', class: 'input', autocomplete: 'current-password' });
  const pw1 = el('input', { type: 'password', class: 'input', autocomplete: 'new-password' });
  const pw2 = el('input', { type: 'password', class: 'input', autocomplete: 'new-password' });
  const hint = el('p', { class: 'hint' });
  const err = el('p', { class: 'error', role: 'alert' });
  pw1.addEventListener('input', () => { hint.textContent = passwordHint(pw1.value).text; });
  const body = el('div', { class: 'dlg-body' },
    el('label', {}, 'Current password', cur),
    el('label', {}, 'New password', pw1),
    hint,
    el('label', {}, 'New password again', pw2),
    el('p', { class: 'muted', text: 'Your recovery code stays the same.' }),
    err,
  );
  const v = await openDialog({
    title: 'Change password',
    body,
    buttons: [{ label: 'Cancel', value: false }, { label: 'Change password', value: true, kind: 'primary' }],
    onOpen: () => cur.focus(),
    validate: async () => {
      if (!passwordHint(pw1.value).ok) { err.textContent = 'The new password needs at least 8 characters.'; return false; }
      if (pw1.value !== pw2.value) { err.textContent = 'The two new passwords don\'t match.'; return false; }
      err.textContent = 'Checking…';
      try {
        await unlockWithPassword(app.header, cur.value);
      } catch {
        err.textContent = 'The current password is not right.';
        return false;
      }
      app.header = await changePassword(app.header, app.dk, pw1.value);
      await app.save();
      return true;
    },
  });
  if (v === true) toast('Password changed');
}
