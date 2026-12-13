// Screens for Google Drive backup: the daily check, the "needs a click" banner, the settings section,
// and restoring from Drive (also from the lock screen after Chrome's data was cleared).

import {
  runDriveBackup, shouldRunToday, isValidClientId, storedClientId, storeClientId, driveBackups, downloadBackup, friendlyError,
} from './drive.js';
import { restoreBackup } from './backup.js';
import { formatStamp } from './dates.js';
import { el, openDialog, banner, removeBanner, toast } from './ui.js';

let triedToday = null; // local date key of the last automatic attempt this session

const dayKey = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

export async function backUpToDriveNow(app) {
  toast('Backing up to Google Drive…', 4000);
  const r = await runDriveBackup(app, { interactive: true });
  if (r.ok) {
    removeBanner('drive');
    removeBanner('backup');
    toast('Backed up to Google Drive');
  } else {
    banner('drive', { text: `Google Drive backup failed: ${r.error}`, kind: 'warn', actions: [{ label: 'Try again', onClick: () => backUpToDriveNow(app) }] });
  }
  return r;
}

/** Called on unlock and every hour. Runs the day's backup once, quietly if Google allows it. */
export async function dailyDriveCheck(app) {
  if (!app.unlocked) return;
  const d = app.state.settings.drive;
  const now = new Date();
  if (!shouldRunToday(d, now) || triedToday === dayKey(now)) return;
  triedToday = dayKey(now);
  const r = await runDriveBackup(app, { interactive: false });
  if (r.ok) return;
  // Browsers block Google's sign-in window unless it follows a click, so ask for one click.
  banner('drive', {
    text: 'Today\'s Google Drive backup needs one click to sign in to Google.',
    kind: 'info',
    actions: [{ label: 'Back up to Drive now', onClick: () => backUpToDriveNow(app) }],
  });
}

/** The Drive part of the Settings dialog. Returns { node, apply } where apply() copies the fields into settings. */
export function driveSettingsSection(app) {
  const d = app.state.settings.drive;
  const enabled = el('input', { type: 'checkbox', checked: d.enabled });
  const clientId = el('input', { class: 'input', autocomplete: 'off', spellcheck: 'false', value: d.clientId || storedClientId(), placeholder: '123456789012-abc….apps.googleusercontent.com' });
  const status = el('p', { class: 'muted' });
  const showStatus = () => {
    const parts = [d.lastBackupAt ? `Last Drive backup: ${formatStamp(new Date(d.lastBackupAt))}.` : 'No Drive backup yet.'];
    if (d.lastError) parts.push(`Last problem (${formatStamp(new Date(d.lastError.at))}): ${d.lastError.message}`);
    status.textContent = parts.join(' ');
  };
  showStatus();
  const err = el('p', { class: 'error', role: 'alert' });
  const apply = () => {
    const id = clientId.value.trim();
    if (id && !isValidClientId(id)) { err.textContent = 'That does not look like a Google client ID (it ends in .apps.googleusercontent.com).'; return false; }
    if (enabled.checked && !id) { err.textContent = 'Add your Google client ID to turn on Drive backup.'; return false; }
    err.textContent = '';
    d.clientId = id;
    d.enabled = enabled.checked && !!id;
    storeClientId(id);
    return true;
  };
  const node = el('div', { class: 'dlg-body' },
    el('label', { class: 'check' }, enabled, 'Back up to Google Drive once a day while DocManager is open'),
    el('label', {}, 'Your Google client ID', clientId),
    el('p', { class: 'hint' }, 'Only the encrypted backup is uploaded, to a "DocManager Backups" folder. The newest 14 are kept. Setup steps are in docs/google-drive-setup.md in the project on GitHub.'),
    status,
    err,
    el('div', { class: 'row-inline' },
      el('button', {
        type: 'button', class: 'btn small', text: 'Back up to Drive now',
        onclick: async () => {
          if (!apply()) return;
          if (!d.clientId) { err.textContent = 'Add your Google client ID first.'; return; }
          await backUpToDriveNow(app);
          showStatus();
        },
      }),
      el('button', {
        type: 'button', class: 'btn small', text: 'Restore from Drive…',
        onclick: async () => {
          if (!apply() || !d.clientId) { err.textContent = err.textContent || 'Add your Google client ID first.'; return; }
          const result = await restoreFromDrive(d.clientId, d.folderId, app.state.tasks.length);
          if (!result) return;
          app.adopt(result);
          document.querySelectorAll('dialog').forEach((x) => x.close());
          toast('Restored from Google Drive');
        },
      }),
    ),
  );
  return { node, apply };
}

/** Pick a backup from Drive and restore it. Resolves with { dk, header, state } or null. */
export async function restoreFromDrive(clientId, folderId = null, currentTaskCount = null) {
  let listing;
  try {
    listing = await driveBackups(clientId, folderId);
  } catch (e) {
    await openDialog({ title: 'Google Drive', body: `Could not reach your Drive backups: ${friendlyError(e)}` });
    return null;
  }
  if (!listing.files.length) {
    await openDialog({ title: 'Google Drive', body: 'No DocManager backups were found in this Google account\'s Drive.' });
    return null;
  }
  const pick = el('select', { class: 'input', size: String(Math.min(8, listing.files.length)), 'aria-label': 'Backup to restore' },
    listing.files.map((f, i) => el('option', { value: f.id, selected: i === 0, text: `${formatStamp(new Date(f.createdTime))}  (${Math.ceil(Number(f.size || 0) / 1024)} KB)` })));
  const v = await openDialog({
    title: 'Restore from Google Drive',
    body: el('div', { class: 'dlg-body' }, el('label', {}, 'Backups, newest first', pick)),
    buttons: [{ label: 'Cancel', value: false }, { label: 'Next', value: true, kind: 'primary' }],
  });
  if (v !== true) return null;
  let backup;
  try {
    backup = await downloadBackup(listing.accessToken, pick.value);
  } catch (e) {
    await openDialog({ title: 'Google Drive', body: `Could not download that backup: ${friendlyError(e)}` });
    return null;
  }
  return restoreBackup(backup, { currentTaskCount });
}

/** Lock-screen version: asks for the client ID (Chrome's data may have been cleared). */
export async function restoreFromDriveAtLock() {
  const clientId = el('input', { class: 'input', autocomplete: 'off', spellcheck: 'false', value: storedClientId(), placeholder: '….apps.googleusercontent.com' });
  const err = el('p', { class: 'error', role: 'alert' });
  const v = await openDialog({
    title: 'Restore from Google Drive',
    body: el('div', { class: 'dlg-body' },
      el('p', { text: 'Google will ask you to sign in, then you pick a backup and type the password (or recovery code) that was in use when it was made.' }),
      el('label', {}, 'Your Google client ID', clientId),
      el('p', { class: 'hint', text: 'It is in Google Cloud Console under APIs & Services > Credentials.' }),
      err),
    buttons: [{ label: 'Cancel', value: false }, { label: 'Sign in to Google', value: true, kind: 'primary' }],
    onOpen: () => clientId.focus(),
    validate: () => {
      if (!isValidClientId(clientId.value)) { err.textContent = 'That does not look like a Google client ID.'; return false; }
      return true;
    },
  });
  if (v !== true) return null;
  const id = clientId.value.trim();
  storeClientId(id);
  const result = await restoreFromDrive(id);
  if (result) result.state.settings.drive.clientId = result.state.settings.drive.clientId || id;
  return result;
}
