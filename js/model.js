// The data model: one state object, encrypted and saved as a whole.

import { defaultDue, formatStamp, formatTime, formatDay, sameDay } from './dates.js';

export const SCHEMA_VERSION = 1;
export const PRIORITIES = ['high', 'medium', 'low'];
export const PRIORITY_LABEL = { high: 'High', medium: 'Medium', low: 'Low' };
const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };
const LOG_LIMIT = 500;

export function defaultSettings() {
  return {
    textSize: 1.0,
    theme: 'light',
    autoLockMinutes: 5,
    archiveAfterDays: 14,
    defaultDueTime: '17:00',
    defaultDueWorkingDays: 2,
    workingDays: [1, 2, 3, 4, 5],
    backupReminderDays: 7,
    lastBackupAt: null,
  };
}

export function defaultState(now = new Date()) {
  return {
    schemaVersion: SCHEMA_VERSION,
    createdAt: now.toISOString(),
    settings: defaultSettings(),
    tasks: [],
    templates: [],
    undo: [],
  };
}

export function newId() {
  const b = globalThis.crypto.getRandomValues(new Uint8Array(8));
  return 't' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function newTask(now = new Date(), settings = defaultSettings(), fields = {}) {
  const due = defaultDue(now, {
    days: settings.defaultDueWorkingDays,
    time: settings.defaultDueTime,
    workingDays: settings.workingDays,
  });
  const task = {
    id: newId(),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    title: '',
    patient: { name: '', urn: '', phone: '', email: '' },
    priority: 'medium',
    dueAt: due.toISOString(),
    showFrom: null,
    tags: [],
    notesHtml: '',
    noAnswerCount: 0,
    callBackAt: null,
    completedAt: null,
    archivedAt: null,
    alerted: { due: null, callBack: null },
    log: [],
    ...fields,
  };
  task.patient = { name: '', urn: '', phone: '', email: '', ...(fields.patient || {}) };
  appendLog(task, 'created', '', now);
  return task;
}

/** Title shown in the list: title, else patient name + URN, else "Untitled task". */
export function displayTitle(task) {
  const t = (task.title || '').trim();
  if (t) return t;
  const name = (task.patient?.name || '').trim();
  const urn = (task.patient?.urn || '').trim();
  if (name && urn) return `${name} (${urn})`;
  if (name) return name;
  if (urn) return `URN ${urn}`;
  return 'Untitled task';
}

export function appendLog(task, action, detail = '', now = new Date()) {
  task.log = task.log || [];
  task.log.push({ at: now.toISOString(), action, detail });
  if (task.log.length > LOG_LIMIT) task.log.splice(0, task.log.length - LOG_LIMIT);
  task.updatedAt = now.toISOString();
}

export function isOpen(task) {
  return !task.completedAt;
}

export function isOverdue(task, now = new Date()) {
  return isOpen(task) && !!task.dueAt && new Date(task.dueAt) < now;
}

/** Open tasks: overdue first, then due soonest, then priority (High first). No due date goes last. */
export function sortOpenTasks(tasks, now = new Date()) {
  return tasks.filter(isOpen).slice().sort((a, b) => {
    const ao = isOverdue(a, now) ? 0 : 1;
    const bo = isOverdue(b, now) ? 0 : 1;
    if (ao !== bo) return ao - bo;
    const ad = a.dueAt ? new Date(a.dueAt).getTime() : Infinity;
    const bd = b.dueAt ? new Date(b.dueAt).getTime() : Infinity;
    if (ad !== bd) return ad - bd;
    const ap = PRIORITY_RANK[a.priority] ?? 1;
    const bp = PRIORITY_RANK[b.priority] ?? 1;
    if (ap !== bp) return ap - bp;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });
}

/** Completed tasks, newest completion first. */
export function completedTasks(tasks) {
  return tasks.filter((t) => !!t.completedAt).sort((a, b) => b.completedAt.localeCompare(a.completedAt));
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** Add one line at the end of the notes. */
export function addNoteLine(task, text) {
  const line = `<div>${escapeHtml(text)}</div>`;
  const html = (task.notesHtml || '').trim();
  task.notesHtml = html ? html + line : line;
}

function whenText(date, now) {
  return sameDay(date, now) ? formatTime(date) : `${formatDay(date)} ${formatTime(date)}`;
}

/** The text each action button adds to the notes. */
export function actionLine(kind, now = new Date(), extra = {}) {
  const stamp = `[${formatStamp(now)}]`;
  switch (kind) {
    case 'noAnswer': return `${stamp} Called, no answer.`;
    case 'emailSent': return `${stamp} Email sent.`;
    case 'emailReceived': return `${stamp} Email received from patient.`;
    case 'callBack': return `${stamp} Call back arranged for ${whenText(extra.at, now)}.`;
    default: throw new Error(`Unknown action ${kind}`);
  }
}

export function recordNoAnswer(task, now = new Date()) {
  addNoteLine(task, actionLine('noAnswer', now));
  task.noAnswerCount = (task.noAnswerCount || 0) + 1;
  appendLog(task, 'no answer', `count ${task.noAnswerCount}`, now);
}

export function recordEmailSent(task, now = new Date()) {
  addNoteLine(task, actionLine('emailSent', now));
  appendLog(task, 'email sent', '', now);
}

export function recordEmailReceived(task, now = new Date()) {
  addNoteLine(task, actionLine('emailReceived', now));
  appendLog(task, 'email received', '', now);
}

export function setCallBack(task, at, now = new Date()) {
  addNoteLine(task, actionLine('callBack', now, { at }));
  task.callBackAt = at.toISOString();
  task.alerted = { ...(task.alerted || {}), callBack: null };
  appendLog(task, 'call back set', formatStamp(at), now);
}

export function completeTask(task, now = new Date()) {
  task.completedAt = now.toISOString();
  task.archivedAt = null;
  appendLog(task, 'done', '', now);
}

export function reopenTask(task, now = new Date()) {
  task.completedAt = null;
  task.archivedAt = null;
  appendLog(task, 'reopened', '', now);
}

/** Mark tasks archived once they have been complete for archiveAfterDays. Returns how many changed. */
export function archiveSweep(state, now = new Date()) {
  const days = Number(state.settings?.archiveAfterDays ?? 14);
  let changed = 0;
  for (const t of state.tasks) {
    if (t.completedAt && !t.archivedAt && now - new Date(t.completedAt) >= days * 86400000) {
      t.archivedAt = now.toISOString();
      changed++;
    }
  }
  return changed;
}

/** Plain text of the notes, for searching. */
export function notesText(task) {
  return String(task.notesHtml || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

export function matchesSearch(task, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  const hay = [task.title, task.patient?.name, task.patient?.urn, task.patient?.phone, task.patient?.email, notesText(task)]
    .join(' ').toLowerCase();
  return q.split(/\s+/).every((word) => hay.includes(word));
}

/**
 * Bring an older or partial state up to date. Returns { state, migrated }.
 * `migrated` is true when the schema version changed (the caller keeps a backup copy first).
 */
export function migrate(input) {
  const state = input && typeof input === 'object' ? input : defaultState();
  const from = Number(state.schemaVersion || 1);
  if (from > SCHEMA_VERSION) {
    throw new Error(`This data was saved by a newer version of DocManager (schema ${from}). Please reload to update.`);
  }
  // Future migrations go here, e.g. if (from < 2) { ... }
  state.settings = { ...defaultSettings(), ...(state.settings || {}) };
  state.tasks = Array.isArray(state.tasks) ? state.tasks : [];
  state.templates = Array.isArray(state.templates) ? state.templates : [];
  state.undo = Array.isArray(state.undo) ? state.undo : [];
  for (const t of state.tasks) {
    t.patient = { name: '', urn: '', phone: '', email: '', ...(t.patient || {}) };
    t.priority = PRIORITIES.includes(t.priority) ? t.priority : 'medium';
    t.tags = Array.isArray(t.tags) ? t.tags : [];
    t.log = Array.isArray(t.log) ? t.log : [];
    t.alerted = { due: null, callBack: null, ...(t.alerted || {}) };
    t.noAnswerCount = Number(t.noAnswerCount || 0);
  }
  const migrated = from !== SCHEMA_VERSION;
  state.schemaVersion = SCHEMA_VERSION;
  return { state, migrated };
}

/** Alerts that are due now: call-backs and due times that have passed and haven't been shown yet. */
export function dueAlerts(state, now = new Date()) {
  const out = [];
  for (const t of state.tasks) {
    if (!isOpen(t)) continue;
    if (t.callBackAt && new Date(t.callBackAt) <= now && t.alerted?.callBack !== t.callBackAt) {
      out.push({ task: t, kind: 'callBack', at: t.callBackAt });
    }
    if (t.dueAt && new Date(t.dueAt) <= now && t.alerted?.due !== t.dueAt) {
      out.push({ task: t, kind: 'due', at: t.dueAt });
    }
  }
  return out;
}

export function markAlerted(alert) {
  alert.task.alerted = { ...(alert.task.alerted || {}), [alert.kind]: alert.at };
}

/** Should the weekly backup reminder show? */
export function backupDue(state, now = new Date()) {
  const s = state.settings;
  if (!s.lastBackupAt) return state.tasks.length > 0;
  return now - new Date(s.lastBackupAt) >= (s.backupReminderDays || 7) * 86400000;
}
