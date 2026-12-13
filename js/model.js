// The data model: one state object, encrypted and saved as a whole.

import { defaultDue, formatStamp, formatTime, formatDay, sameDay, addWorkingDays, atTime, isWorkingDay } from './dates.js';
import { defaultTemplates, defaultRecordsTemplate } from './templates.js';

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
    emailSignature: '',
    lastSummaryDate: null,
    noAnswerSuggestAt: 3,
    recordsEmail: '',
    recordsTemplate: defaultRecordsTemplate(),
    drive: {
      enabled: false,
      clientId: '',
      folderId: null,
      keep: 14,
      lastBackupAt: null,
      lastError: null,
    },
  };
}

export function defaultState(now = new Date()) {
  return {
    schemaVersion: SCHEMA_VERSION,
    createdAt: now.toISOString(),
    settings: defaultSettings(),
    tasks: [],
    templates: defaultTemplates(),
    undo: [],
  };
}

export const DEFAULT_TAGS = ['Bloods', 'Imaging', 'Referral', 'Personal'];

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
    case 'emailSent': return `${stamp} Email sent${extra.template ? ` (${extra.template})` : ''}.`;
    case 'emailReceived': return `${stamp} Email received from patient.`;
    case 'recordsRequest': return `${stamp} Results request sent to medical records.`;
    case 'callBack': return `${stamp} Call back arranged for ${whenText(extra.at, now)}.`;
    default: throw new Error(`Unknown action ${kind}`);
  }
}

export function recordNoAnswer(task, now = new Date()) {
  addNoteLine(task, actionLine('noAnswer', now));
  task.noAnswerCount = (task.noAnswerCount || 0) + 1;
  appendLog(task, 'no answer', `count ${task.noAnswerCount}`, now);
}

export function recordEmailSent(task, now = new Date(), template = '') {
  addNoteLine(task, actionLine('emailSent', now, { template }));
  appendLog(task, 'email sent', template, now);
}

export function recordRecordsRequest(task, now = new Date()) {
  addNoteLine(task, actionLine('recordsRequest', now));
  appendLog(task, 'results request sent to medical records', '', now);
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
  const hay = [task.title, task.patient?.name, task.patient?.urn, task.patient?.phone, task.patient?.email, notesText(task), ...(task.tags || [])]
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
  const defaults = defaultSettings();
  state.settings = { ...defaults, ...(state.settings || {}) };
  state.settings.drive = { ...defaults.drive, ...(state.settings.drive || {}) };
  state.tasks = Array.isArray(state.tasks) ? state.tasks : [];
  state.templates = Array.isArray(state.templates) && state.templates.length ? state.templates : defaultTemplates();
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
  const times = [s.lastBackupAt, s.drive && s.drive.enabled ? s.drive.lastBackupAt : null].filter(Boolean).map((t) => new Date(t).getTime());
  if (!times.length) return state.tasks.length > 0;
  return now - Math.max(...times) >= (s.backupReminderDays || 7) * 86400000;
}


// ---------------------------------------------------------------- Stage 2 extras

const normUrn = (u) => String(u || '').trim().toUpperCase().replace(/\s+/g, '');

/** Other open tasks that share this URN (ignores case and spaces). */
export function duplicateUrnTasks(tasks, urn, exceptId = null) {
  const key = normUrn(urn);
  if (!key) return [];
  return tasks.filter((t) => isOpen(t) && t.id !== exceptId && normUrn(t.patient?.urn) === key);
}

/** A recall is hidden from the list until its showFrom date. */
export function isHiddenRecall(task, now = new Date()) {
  return !!task.showFrom && new Date(task.showFrom) > now;
}

export const FILTERS = {
  all: 'All',
  overdue: 'Overdue',
  today: 'Due today',
  high: 'High',
  recalls: 'Recalls',
};

/**
 * Open tasks for the list, sorted, after the filter, tag and search.
 * Recalls stay hidden until their showFrom date, except under the "Recalls" filter, which shows only those.
 */
export function visibleOpenTasks(tasks, now = new Date(), { filter = 'all', tag = '', query = '' } = {}) {
  return sortOpenTasks(tasks, now).filter((t) => {
    const hidden = isHiddenRecall(t, now);
    if (filter === 'recalls') { if (!hidden) return false; } else if (hidden) return false;
    if (filter === 'overdue' && !isOverdue(t, now)) return false;
    if (filter === 'today' && !(t.dueAt && sameDay(new Date(t.dueAt), now))) return false;
    if (filter === 'high' && t.priority !== 'high') return false;
    if (tag && !(t.tags || []).some((x) => x.toLowerCase() === tag.toLowerCase())) return false;
    return matchesSearch(t, query);
  });
}

export function allTags(tasks) {
  const seen = new Map();
  for (const tag of DEFAULT_TAGS) seen.set(tag.toLowerCase(), tag);
  for (const t of tasks) for (const tag of t.tags || []) if (!seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag);
  return [...seen.values()];
}

export function addTag(task, tag, now = new Date()) {
  const clean = String(tag || '').trim().replace(/\s+/g, ' ').slice(0, 30);
  if (!clean) return false;
  task.tags = task.tags || [];
  if (task.tags.some((x) => x.toLowerCase() === clean.toLowerCase())) return false;
  task.tags.push(clean);
  appendLog(task, 'tag added', clean, now);
  return true;
}

export function removeTag(task, tag, now = new Date()) {
  const before = (task.tags || []).length;
  task.tags = (task.tags || []).filter((x) => x !== tag);
  if (task.tags.length !== before) appendLog(task, 'tag removed', tag, now);
}

export const SNOOZES = { '1d': { label: '+1 day', days: 1 }, '2d': { label: '+2 days', days: 2 }, '1w': { label: '+1 week', days: 5 } };

/** New due date for a snooze, in working days from the later of now and the current due date, keeping the time of day. */
export function snoozeDate(task, kind, now = new Date(), settings = defaultSettings()) {
  const s = SNOOZES[kind];
  if (!s) throw new Error(`Unknown snooze ${kind}`);
  const due = task.dueAt ? new Date(task.dueAt) : null;
  const base = due && due > now ? due : now;
  const time = due ? formatTime(due) : settings.defaultDueTime;
  return atTime(addWorkingDays(base, s.days, settings.workingDays), time);
}

export function snoozeTask(task, kind, now = new Date(), settings = defaultSettings()) {
  const next = snoozeDate(task, kind, now, settings);
  task.dueAt = next.toISOString();
  task.alerted = { ...(task.alerted || {}), due: null };
  appendLog(task, 'snoozed', `${SNOOZES[kind].label} to ${formatStamp(next)}`, now);
  return next;
}

/** Due date N months ahead at the default time, moved forward to a working day. */
export function recallDue(now, months, settings = defaultSettings()) {
  const d = new Date(now.getFullYear(), now.getMonth() + months, 1);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(now.getDate(), lastDay));
  while (settings.workingDays.length && !isWorkingDay(d, settings.workingDays)) d.setDate(d.getDate() + 1);
  return atTime(d, settings.defaultDueTime);
}

/** Make the task a recall: hidden until `daysBefore` days before it is due. 0 or null clears it. */
export function setRecall(task, daysBefore, now = new Date()) {
  if (!daysBefore || !task.dueAt) {
    task.showFrom = null;
    appendLog(task, 'recall', 'cleared', now);
    return null;
  }
  const due = new Date(task.dueAt);
  const show = new Date(due.getFullYear(), due.getMonth(), due.getDate() - daysBefore);
  task.showFrom = show.toISOString();
  appendLog(task, 'recall', `shows from ${formatStamp(show)}`, now);
  return show;
}

/** Counts for the start-of-day summary. */
export function daySummary(state, now = new Date()) {
  const open = state.tasks.filter(isOpen);
  const visible = open.filter((t) => !isHiddenRecall(t, now));
  return {
    overdue: visible.filter((t) => isOverdue(t, now)).length,
    dueToday: visible.filter((t) => t.dueAt && sameDay(new Date(t.dueAt), now) && !isOverdue(t, now)).length,
    callBacks: open.filter((t) => t.callBackAt && sameDay(new Date(t.callBackAt), now)).length,
    recallsToday: open.filter((t) => t.showFrom && sameDay(new Date(t.showFrom), now)).length,
    open: visible.length,
  };
}

export function summaryText(sum) {
  const parts = [];
  const n = (x, one, many) => `${x} ${x === 1 ? one : many}`;
  parts.push(n(sum.overdue, 'overdue', 'overdue'));
  parts.push(`${sum.dueToday} due today`);
  parts.push(n(sum.callBacks, 'call-back today', 'call-backs today'));
  if (sum.recallsToday) parts.push(n(sum.recallsToday, 'recall now showing', 'recalls now showing'));
  return parts.join(', ') + '.';
}

/** Should the no-answer suggestion show? */
export function noAnswerSuggestion(task, settings = defaultSettings()) {
  const at = settings.noAnswerSuggestAt || 3;
  if ((task.noAnswerCount || 0) < at) return null;
  return `Called ${task.noAnswerCount} times with no answer. Consider an email or a letter instead.`;
}

// ----- undo -----
const UNDO_LIMIT = 20;

/** Remember a task as it is now, before a change. `task` may be a snapshot of a task about to be deleted. */
export function pushUndo(state, label, task, now = new Date()) {
  state.undo = state.undo || [];
  state.undo.push({ label, at: now.toISOString(), id: task.id, task: JSON.parse(JSON.stringify(task)) });
  if (state.undo.length > UNDO_LIMIT) state.undo.splice(0, state.undo.length - UNDO_LIMIT);
}

/** Put the last remembered task back as it was. Returns the undo entry, or null if there is nothing to undo. */
export function applyUndo(state, now = new Date()) {
  const entry = (state.undo || []).pop();
  if (!entry) return null;
  const restored = JSON.parse(JSON.stringify(entry.task));
  appendLog(restored, 'undo', entry.label, now);
  const i = state.tasks.findIndex((t) => t.id === entry.id);
  if (i >= 0) state.tasks[i] = restored; else state.tasks.push(restored);
  return entry;
}

/** All tasks' log entries, newest first, for the Activity log view. */
export function activityLog(tasks, { limit = 300, query = '' } = {}) {
  const needle = query.trim().toLowerCase();
  const rows = [];
  for (const t of tasks) {
    const title = displayTitle(t);
    for (const e of t.log || []) {
      if (needle && !`${title} ${e.action} ${e.detail || ''}`.toLowerCase().includes(needle)) continue;
      rows.push({ at: e.at, action: e.action, detail: e.detail || '', taskId: t.id, title });
    }
  }
  rows.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return rows.slice(0, limit);
}
