// Dialogs and banners for the Stage 2 extras: email templates, results reformatter, new task from a paste,
// the activity log across all tasks, the shortcuts list and the start-of-day summary.

import { fillTemplate, mailtoUrl } from './templates.js';
import { reformatResults } from './reformat.js';
import { parsePatientText } from './parse-patient.js';
import { activityLog, daySummary, summaryText, duplicateUrnTasks, displayTitle, isOpen } from './model.js';
import { formatStamp } from './dates.js';
import { copyText } from './editor.js';
import { el, openDialog, banner, toast } from './ui.js';

// ------------------------------------------------------------------ email templates

/**
 * Pick a template, edit the wording, then open it in the mail app or copy it.
 * Resolves with { template } when the email was opened or copied, or null.
 */
export async function emailTemplateDialog(app, task) {
  const templates = app.state.templates || [];
  if (!templates.length) {
    await openDialog({ title: 'No templates', body: 'Add a template in Settings > Email templates first.' });
    return null;
  }
  const pick = el('select', { class: 'input', 'aria-label': 'Template' },
    templates.map((t, i) => el('option', { value: String(i), text: t.name })));
  const to = el('input', { class: 'input', type: 'email', autocomplete: 'off' });
  const subject = el('input', { class: 'input', autocomplete: 'off' });
  const body = el('textarea', { class: 'input textarea', rows: '11' });
  const note = el('p', { class: 'hint' });
  const fill = () => {
    const out = fillTemplate(templates[Number(pick.value)], task, app.state.settings);
    to.value = out.to;
    subject.value = out.subject;
    body.value = out.body;
    note.textContent = out.to ? '' : 'No email address on this task yet. You can type one here.';
    if (!app.state.settings.emailSignature) note.textContent += ' Tip: add your signature in Settings so it fills in for you.';
  };
  pick.addEventListener('change', fill);
  fill();
  const content = el('div', { class: 'dlg-body' },
    el('label', {}, 'Template', pick),
    el('label', {}, 'To', to),
    el('label', {}, 'Subject', subject),
    el('label', {}, 'Message (you can edit it here)', body),
    note,
  );
  const v = await openDialog({
    title: 'Email from a template',
    wide: true,
    body: content,
    buttons: [
      { label: 'Cancel', value: false },
      { label: 'Copy text', value: 'copy' },
      { label: 'Open in mail app', value: 'open', kind: 'primary' },
    ],
    onOpen: () => body.focus(),
  });
  if (v !== 'copy' && v !== 'open') return null;
  const mail = { to: to.value.trim(), subject: subject.value, body: body.value };
  if (v === 'copy') {
    await copyText(`Subject: ${mail.subject}\n\n${mail.body}`);
  } else {
    const a = el('a', { href: mailtoUrl(mail), hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
  }
  return { template: templates[Number(pick.value)].name, how: v, to: mail.to };
}

// ------------------------------------------------------------------ medical records request

/**
 * Before opening the "Email results to patient" request: make sure the medical records address is set
 * (asks for it once) and warn if the task has no name or URN. Resolves true to go ahead.
 */
export async function recordsRequestCheck(app, task) {
  const s = app.state.settings;
  if (!(s.recordsEmail || '').trim()) {
    const input = el('input', { class: 'input', type: 'email', autocomplete: 'off', placeholder: 'records@example.com' });
    const err = el('p', { class: 'error', role: 'alert' });
    const v = await openDialog({
      title: 'Medical records email address',
      body: el('div', { class: 'dlg-body' },
        el('p', { text: 'Which address should results requests go to? You only set this once. You can change it later in Settings > Email.' }),
        el('label', {}, 'Medical records email', input), err),
      buttons: [{ label: 'Cancel', value: false }, { label: 'Save and continue', value: true, kind: 'primary' }],
      onOpen: () => input.focus(),
      validate: () => {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim())) { err.textContent = 'Please type a full email address.'; return false; }
        return true;
      },
    });
    if (v !== true) return false;
    s.recordsEmail = input.value.trim();
    app.changed({ list: false });
  }
  const missing = [];
  if (!(task.patient?.name || '').trim()) missing.push('name');
  if (!(task.patient?.urn || '').trim()) missing.push('URN');
  if (missing.length) {
    const v = await openDialog({
      title: `No patient ${missing.join(' or ')}`,
      body: `This task has no patient ${missing.join(' or ')}, so medical records may not know who the results are for. Add it in Details first, or open the email anyway.`,
      buttons: [{ label: 'Go back', value: false, kind: 'primary' }, { label: 'Open anyway', value: true }],
    });
    if (v !== true) return false;
  }
  return true;
}

// ------------------------------------------------------------------ results reformatter

/** Paste raw results, preview the tidy version. Resolves with the result of reformatResults, or null. */
export async function reformatDialog() {
  const input = el('textarea', { class: 'input textarea mono', rows: '9', placeholder: 'Paste the results text here (no names or other identifiers needed).' });
  const preview = el('div', { class: 'reformat-preview', 'aria-live': 'polite' });
  const counts = el('p', { class: 'hint' });
  let result = null;
  const update = () => {
    result = reformatResults(input.value);
    preview.innerHTML = result.html || '<span class="muted">The tidy version shows here.</span>';
    counts.textContent = input.value.trim()
      ? `${result.recognised} result line${result.recognised === 1 ? '' : 's'} tidied, ${result.abnormal} flagged, ${result.unrecognised} other line${result.unrecognised === 1 ? '' : 's'} kept exactly as pasted.`
      : '';
  };
  input.addEventListener('input', update);
  update();
  const content = el('div', { class: 'dlg-body' },
    el('label', {}, 'Raw results', input),
    el('div', {}, el('div', { class: 'label-like', text: 'Tidy version' }), preview),
    counts,
    el('p', { class: 'hint', text: 'High results show in red, low in blue. Lines it does not recognise are never changed.' }),
  );
  const v = await openDialog({
    title: 'Reformat results',
    wide: true,
    body: content,
    buttons: [
      { label: 'Cancel', value: false },
      { label: 'Copy tidy text', value: 'copy' },
      { label: 'Add to notes', value: 'insert', kind: 'primary' },
    ],
    onOpen: () => input.focus(),
    validate: () => {
      if (!input.value.trim()) { counts.textContent = 'Paste some results first.'; return false; }
      return true;
    },
  });
  if (v === 'copy') {
    await copyText(result.text);
    toast('Tidy text copied');
    return null;
  }
  return v === 'insert' ? result : null;
}

// ------------------------------------------------------------------ new task from a paste

/** Paste a block from the medical software; name, URN, phone and email are read out. Resolves with fields or null. */
export async function newFromPasteDialog(app) {
  const input = el('textarea', { class: 'input textarea mono', rows: '7', placeholder: 'Paste the patient details block here.' });
  const f = {
    name: el('input', { class: 'input', autocomplete: 'off' }),
    urn: el('input', { class: 'input', autocomplete: 'off' }),
    phone: el('input', { class: 'input', autocomplete: 'off' }),
    email: el('input', { class: 'input', autocomplete: 'off' }),
  };
  const dup = el('p', { class: 'warning-box', hidden: true });
  const keepText = el('input', { type: 'checkbox' });
  const checkDup = () => {
    const d = duplicateUrnTasks(app.state.tasks, f.urn.value);
    dup.hidden = !d.length;
    dup.textContent = d.length ? `An open task already has this URN: ${d.map(displayTitle).join('; ')}.` : '';
  };
  input.addEventListener('input', () => {
    const p = parsePatientText(input.value);
    for (const k of Object.keys(f)) f[k].value = p[k];
    checkDup();
  });
  f.urn.addEventListener('input', checkDup);
  const content = el('div', { class: 'dlg-body' },
    el('label', {}, 'Pasted text', input),
    el('p', { class: 'hint', text: 'Check what was picked up and fix anything before creating the task. Nothing is required.' }),
    el('div', { class: 'field-grid tight' },
      el('label', {}, 'Patient name', f.name),
      el('label', {}, 'URN', f.urn),
      el('label', {}, 'Phone', f.phone),
      el('label', {}, 'Email', f.email),
    ),
    dup,
    el('label', { class: 'check' }, keepText, 'Also put the pasted text in the notes'),
  );
  const v = await openDialog({
    title: 'New task from a paste',
    wide: true,
    body: content,
    buttons: [{ label: 'Cancel', value: false }, { label: 'Create task', value: true, kind: 'primary' }],
    onOpen: () => input.focus(),
  });
  if (v !== true) return null;
  return {
    patient: { name: f.name.value.trim(), urn: f.urn.value.trim(), phone: f.phone.value.trim(), email: f.email.value.trim() },
    notesText: keepText.checked ? input.value : '',
  };
}

// ------------------------------------------------------------------ activity log across all tasks

export async function activityDialog(app) {
  const search = el('input', { type: 'search', class: 'input', placeholder: 'Search the activity log', 'aria-label': 'Search the activity log' });
  const list = el('ol', { class: 'activity-list' });
  let chosen = null;
  const render = () => {
    const rows = activityLog(app.state.tasks, { query: search.value });
    list.replaceChildren();
    if (!rows.length) list.append(el('li', { class: 'muted', text: 'Nothing found.' }));
    for (const r of rows) {
      list.append(el('li', {},
        el('span', { class: 'act-when', text: formatStamp(new Date(r.at)) }),
        el('button', {
          type: 'button', class: 'link', text: r.title,
          onclick: () => { chosen = r.taskId; list.closest('dialog').close(); },
        }),
        el('span', { text: ` ${r.action}${r.detail ? ` (${r.detail})` : ''}` }),
      ));
    }
  };
  search.addEventListener('input', render);
  render();
  await openDialog({
    title: 'Activity log',
    wide: true,
    body: el('div', { class: 'dlg-body' }, search, list,
      el('p', { class: 'hint', text: 'Newest first. Each task keeps its last 500 entries. Click a task to open it.' })),
    buttons: [{ label: 'Close', value: false }],
    onOpen: () => search.focus(),
  });
  if (chosen) {
    const t = app.task(chosen);
    if (!t) return;
    app.showView(isOpen(t) ? 'tasks' : 'history');
    if (isOpen(t)) app.clearFilters();
    app.select(chosen);
  }
}

// ------------------------------------------------------------------ keyboard shortcuts list

export const SHORTCUTS = [
  ['Alt+N', 'New task'],
  ['Alt+V', 'New task from a paste'],
  ['Ctrl+F', 'Search tasks'],
  ['Alt+↑ / Alt+↓', 'Previous / next task in the list'],
  ['Alt+D', 'Done'],
  ['Alt+A', 'No answer'],
  ['Alt+S', 'Email sent'],
  ['Alt+R', 'Email received'],
  ['Alt+B', 'Call back'],
  ['Alt+T', 'Email from a template'],
  ['Alt+P', 'Reformat results'],
  ['Alt+M', 'Email results to patient (request to medical records)'],
  ['Alt+1 / 2 / 3', 'Snooze 1 day / 2 days / 1 week'],
  ['Ctrl+Z', 'Undo the last action (outside the notes)'],
  ['Ctrl+1 … Ctrl+8', 'Text colours in the notes (installed app window)'],
  ['Ctrl+Shift+V', 'Paste into the notes keeping its formatting'],
  ['Alt+L', 'Lock now'],
  ['?', 'This list'],
  ['Esc', 'Close a dialog'],
];

export function shortcutsDialog() {
  const table = el('table', { class: 'shortcuts' },
    el('tbody', {}, SHORTCUTS.map(([k, d]) => el('tr', {}, el('td', {}, el('kbd', { text: k })), el('td', { text: d })))));
  return openDialog({ title: 'Keyboard shortcuts', body: el('div', { class: 'dlg-body' }, table), buttons: [{ label: 'Close', value: true, kind: 'primary' }] });
}

// ------------------------------------------------------------------ start-of-day summary

const dayKey = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

/** Shows once per day, on the first unlock. Returns true if it showed. */
export function startOfDaySummary(app, now = new Date()) {
  const s = app.state.settings;
  if (s.lastSummaryDate === dayKey(now)) return false;
  s.lastSummaryDate = dayKey(now);
  const sum = daySummary(app.state, now);
  if (!sum.open && !sum.callBacks) return false;
  const actions = [];
  if (sum.overdue) actions.push({ label: 'Show overdue', onClick: (close) => { app.setFilter('overdue'); close(); } });
  if (sum.dueToday) actions.push({ label: 'Show due today', onClick: (close) => { app.setFilter('today'); close(); } });
  banner('summary', { text: `Today: ${summaryText(sum)}`, kind: sum.overdue ? 'warn' : 'info', actions });
  return true;
}
