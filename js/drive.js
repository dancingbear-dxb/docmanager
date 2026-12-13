// Google Drive backup. Once a day while DocManager is open, the encrypted backup (.dmbak) is uploaded
// to a "DocManager Backups" folder in the user's own Google Drive, and only the newest copies are kept.
//
// What goes to Google: only the encrypted record, the same bytes as a backup file. buildBackupFile()
// refuses anything that is not an encrypted record, so readable data can never be uploaded.
// Access: Google Identity Services in the browser with the drive.file scope, which lets DocManager see
// only the files it created itself, nothing else in the Drive. The access token is kept in memory only
// and is never saved. The OAuth client ID is the user's own (see docs/google-drive-setup.md).

import { loadVault } from './store.js';
import { buildBackupFile, parseBackupText } from './backup.js';
import { fileDate } from './dates.js';

export const SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const FOLDER_NAME = 'DocManager Backups';
export const GIS_URL = 'https://accounts.google.com/gsi/client';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,createdTime,size';
const CLIENT_ID_KEY = 'dm.driveClientId'; // mirrored outside the vault so the lock screen can restore

// ------------------------------------------------------------------ pure helpers (tested)

export function backupFileName(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `docmanager-backup-${fileDate(now)}-${pad(now.getHours())}${pad(now.getMinutes())}.dmbak`;
}

/** A plausible Google OAuth web client ID. */
export function isValidClientId(id) {
  return /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/i.test(String(id || '').trim());
}

/** Given Drive files (any order), return those to delete so only the newest `keep` remain. */
export function pickDeletions(files, keep) {
  const sorted = [...files].sort((a, b) => String(b.createdTime).localeCompare(String(a.createdTime)));
  return sorted.slice(Math.max(1, keep));
}

/** Has today's (local date) automatic backup not run yet? */
export function shouldRunToday(drive, now = new Date()) {
  if (!drive || !drive.enabled || !isValidClientId(drive.clientId)) return false;
  if (!drive.lastBackupAt) return true;
  const last = new Date(drive.lastBackupAt);
  return !(last.getFullYear() === now.getFullYear() && last.getMonth() === now.getMonth() && last.getDate() === now.getDate());
}

/** multipart/related body for a Drive upload. */
export function buildMultipartBody(metadata, content, boundary) {
  return [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/octet-stream',
    '',
    content,
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

/** Escape a value for a Drive search query string. */
export function q(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function friendlyError(err) {
  const m = String(err && err.message ? err.message : err);
  if (/popup_closed|popup_failed|popup.*blocked/i.test(m)) return 'The Google sign-in window was closed or blocked.';
  if (/access_denied/i.test(m)) return 'Google access was not allowed.';
  if (/idpiframe|origin|redirect_uri|invalid_client/i.test(m)) return 'Google refused the client ID. Check the setup steps (authorised JavaScript origin).';
  if (/Failed to fetch|NetworkError|offline/i.test(m)) return 'No connection to Google right now.';
  if (/401/.test(m)) return 'Google sign-in expired. It will ask again next time.';
  return m.length > 160 ? `${m.slice(0, 160)}…` : m;
}

// ------------------------------------------------------------------ client ID mirror

export function storedClientId() {
  try { return localStorage.getItem(CLIENT_ID_KEY) || ''; } catch { return ''; }
}
export function storeClientId(id) {
  try {
    if (id) localStorage.setItem(CLIENT_ID_KEY, id); else localStorage.removeItem(CLIENT_ID_KEY);
  } catch { /* storage unavailable */ }
}

// ------------------------------------------------------------------ Google sign-in (token in memory only)

let gisPromise = null;
let token = null; // { value, expiresAt, clientId }

function loadGis() {
  if (window.google && window.google.accounts && window.google.accounts.oauth2) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GIS_URL;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { gisPromise = null; reject(new Error('Could not load Google sign-in (no connection?)')); };
    document.head.append(s);
  });
  return gisPromise;
}

/**
 * Get an access token. interactive=false tries silently (no window) and fails if Google needs the user;
 * interactive=true may show Google's sign-in/consent window (must follow a click).
 */
export async function getToken(clientId, { interactive = false } = {}) {
  if (token && token.clientId === clientId && token.expiresAt - Date.now() > 60000) return token.value;
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (resp) => {
        if (resp.error) { reject(new Error(resp.error)); return; }
        token = { value: resp.access_token, expiresAt: Date.now() + (Number(resp.expires_in) || 3600) * 1000, clientId };
        resolve(token.value);
      },
      error_callback: (e) => reject(new Error((e && (e.type || e.message)) || 'popup_failed')),
    });
    client.requestAccessToken({ prompt: interactive ? '' : 'none' });
  });
}

export function forgetToken() {
  if (token && window.google?.accounts?.oauth2?.revoke) {
    try { window.google.accounts.oauth2.revoke(token.value, () => {}); } catch { /* ignore */ }
  }
  token = null;
}

async function api(path, accessToken, opts = {}) {
  const res = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
    ...opts,
    headers: { Authorization: `Bearer ${accessToken}`, ...(opts.headers || {}) },
  });
  if (res.status === 401) token = null;
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.json()).error?.message || ''; } catch { /* no body */ }
    throw new Error(`Google Drive error ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  return res.status === 204 ? null : opts.raw ? res.text() : res.json();
}

async function findFolder(accessToken, folderId) {
  if (folderId) {
    try {
      const f = await api(`/files/${encodeURIComponent(folderId)}?fields=id,trashed`, accessToken);
      if (f && !f.trashed) return f.id;
    } catch { /* folder gone; look it up again */ }
  }
  const query = `mimeType='application/vnd.google-apps.folder' and name='${q(FOLDER_NAME)}' and trashed=false`;
  const r = await api(`/files?q=${encodeURIComponent(query)}&fields=files(id)&spaces=drive`, accessToken);
  return r.files && r.files[0] ? r.files[0].id : null;
}

async function ensureFolder(accessToken, folderId) {
  const found = await findFolder(accessToken, folderId);
  if (found) return found;
  const f = await api('/files?fields=id', accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
  });
  return f.id;
}

export async function listBackups(accessToken, folderId) {
  const query = `'${q(folderId)}' in parents and trashed=false`;
  const r = await api(`/files?q=${encodeURIComponent(query)}&orderBy=createdTime desc&pageSize=100&fields=files(id,name,createdTime,size)`, accessToken);
  return (r.files || []).filter((f) => f.name.endsWith('.dmbak'));
}

/**
 * Upload today's encrypted backup and prune old copies. Updates app.state.settings.drive.
 * interactive: allowed to show Google's window (only after a click).
 */
export async function runDriveBackup(app, { interactive = false } = {}) {
  const d = app.state.settings.drive;
  const now = new Date();
  try {
    if (!isValidClientId(d.clientId)) throw new Error('No Google client ID set yet (see the setup steps).');
    await app.save();
    const record = await loadVault();
    const content = JSON.stringify(buildBackupFile(record, now)); // throws unless encrypted
    const accessToken = await getToken(d.clientId, { interactive });
    d.folderId = await ensureFolder(accessToken, d.folderId);
    const boundary = `dm${crypto.getRandomValues(new Uint32Array(2)).join('')}`;
    const body = buildMultipartBody({ name: backupFileName(now), parents: [d.folderId], mimeType: 'application/octet-stream' }, content, boundary);
    await api(UPLOAD, accessToken, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
    const files = await listBackups(accessToken, d.folderId);
    for (const f of pickDeletions(files, d.keep || 14)) {
      await api(`/files/${encodeURIComponent(f.id)}`, accessToken, { method: 'DELETE' });
    }
    d.lastBackupAt = now.toISOString();
    d.lastError = null;
    app.changed({ list: false });
    return { ok: true };
  } catch (err) {
    d.lastError = { at: now.toISOString(), message: friendlyError(err) };
    app.changed({ list: false });
    return { ok: false, error: d.lastError.message, needsClick: !interactive };
  }
}

/** Fetch the list of backups for the restore picker. Works from the lock screen (clientId given). */
export async function driveBackups(clientId, folderId = null) {
  const accessToken = await getToken(clientId, { interactive: true });
  const folder = await findFolder(accessToken, folderId);
  if (!folder) return { accessToken, files: [] };
  return { accessToken, files: await listBackups(accessToken, folder) };
}

export async function downloadBackup(accessToken, fileId) {
  const text = await api(`/files/${encodeURIComponent(fileId)}?alt=media`, accessToken, { raw: true });
  return parseBackupText(text);
}
