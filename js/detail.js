// Right panel: large header, fields, notes editor, action buttons and activity log.

import {
  displayTitle, isOverdue, PRIORITY_LABEL, appendLog, recordNoAnswer, recordEmailSent, recordEmailReceived,
  setCallBack, completeTask, reopenTask,
} from './model.js';
import {
  formatDue, formatStamp, toLocalInput, fromLocalInput, todayAt, tomorrowAt, defaultDue, addMinutes,
} from './dates.js';
import { formatPhone } from './phone.js';
import { createEditor, copyText } from './editor.js';
import { el, $, toast, openDialog, confirmDialog } from './ui.js';

export function initDetail(app) {
  const f = {
    title: $('#f-title'), name: $('#f-name'), urn: $('#f-urn'), phone: $('#f-phone'), email: $('#f-email'), due: $('#f-due'),
  };
  let current = null;

  const editor = createEditor({
    toolbar: $('#toolbar'),
    area: $('#notes'),
    onChange: (html) => {
      if (!current || current.notesHtml === html) return;
      current.notesHtml = html;
      current.updatedAt = new Date().toISOString();
      app.changed({ list: false });
    },
    onFlash: toast,
  });

  // ----- rendering -----
  function renderHeader() {
    const t = current;
    if (!t) return;
    const now = new Date();
    const name = (t.patient.name || '').trim();
    const header = $('.d-header');
    header.className = `d-header prio-${t.priority}`;
    $('#d-name').textContent = name || displayTitle(t);
    $('#d-sub').textContent = name && (t.title || '').trim() ? t.title.trim() : '';
    $('#d-urn').textContent = (t.patient.urn || '').trim() ? `URN ${t.patient.urn.trim()}` : '';
    const phone = formatPhone(t.patient.phone);
    $('#d-phone').textContent = phone ? `☎ ${phone}` : '';
    $('#d-phone').dataset.copy = phone;
    const email = (t.patient.email || '').trim();
    $('#d-email').textContent = email ? `✉ ${email}` : '';
    $('#d-email').dataset.copy = email;

    const badges = $('#d-badges');
    badges.replaceChildren();
    badges.append(el('span', { class: `badge ${t.priority}`, text: `${PRIORITY_LABEL[t.priority]} priority` }));
    if (t.completedAt) {
      badges.append(el('span', { class: 'badge done', text: `Done ${formatStamp(new Date(t.completedAt))}` }));
    } else {
      if (isOverdue(t, now)) badges.append(el('span', { class: 'badge overdue', text: 'Overdue' }));
      if (t.dueAt) badges.append(el('span', { class: 'badge', text: `Due ${formatDue(new Date(t.dueAt), now)}` }));
      if (t.callBackAt && new Date(t.callBackAt) > now) {
        badges.append(el('span', { class: 'badge', text: `☎ Call back ${formatDue(new Date(t.callBackAt), now)}` }));
      }
    }
    if (t.noAnswerCount) badges.append(el('span', { class: 'badge', text: `Called ${t.noAnswerCount}× with no answer` }));
  }

  function renderLog() {
    const list = $('#log-list');
    list.replaceChildren();
    for (const entry of current.log.slice().reverse()) {
      list.append(el('li', { text: `${formatStamp(new Date(entry.at))}  ${entry.action}${entry.detail ? ' (' + entry.detail + ')' : ''}` }));
    }
  }

  function renderFields() {
    const t = current;
    f.title.value = t.title || '';
    f.name.value = t.patient.name || '';
    f.urn.value = t.patient.urn || '';
    f.phone.value = t.patient.phone || '';
    f.email.value = t.patient.email || '';
    f.due.value = toLocalInput(t.dueAt ? new Date(t.dueAt) : null);
    for (const r of document.querySelectorAll('input[name="prio"]')) r.checked = r.value === t.priority;
  }

  function renderButtons() {
    const done = !!current.completedAt;
    $('#act-done').hidden = done;
    $('#act-reopen').hidden = !done;
  }

  function show(task, { focusTitle = false } = {}) {
    if (current && current.id !== task?.id) editor.flush();
    current = task;
    $('#empty').hidden = !!task;
    $('#detail').hidden = !task;
    if (!task) return;
    renderHeader();
    renderFields();
    renderButtons();
    renderLog();
    editor.setHtml(task.notesHtml);
    const isNew = Date.now() - new Date(task.createdAt).getTime() < 60000 && task.log.length <= 1;
    $('#d-fields').open = isNew || !task.patient.name && !task.title;
    if (focusTitle) f.title.focus();
  }

  function refresh() {
    if (!current) return;
    renderHeader();
    renderButtons();
    renderLog();
  }

  // ----- field edits -----
  const fieldTimers = {};
  function onField(key, apply) {
    clearTimeout(fieldTimers[key]);
    apply();
    current.updatedAt = new Date().toISOString();
    renderHeader();
    // Log once the person pauses, not on every key.
    const task = current;
    fieldTimers[key] = setTimeout(() => {
      appendLog(task, 'edited', key);
      app.changed();
    }, 800);
    app.changed({ save: false });
  }
  f.title.addEventListener('input', () => onField('title', () => { current.title = f.title.value; }));
  f.name.addEventListener('input', () => onField('patient name', () => { current.patient.name = f.name.value; }));
  f.urn.addEventListener('input', () => onField('URN', () => { current.patient.urn = f.urn.value; }));
  f.phone.addEventListener('input', () => onField('phone', () => { current.patient.phone = f.phone.value; }));
  f.email.addEventListener('input', () => onField('email', () => { current.patient.email = f.email.value.trim(); }));

  for (const r of document.querySelectorAll('input[name="prio"]')) {
    r.addEventListener('change', () => {
      if (!r.checked) return;
      current.priority = r.value;
      appendLog(current, 'priority', PRIORITY_LABEL[r.value]);
      renderHeader();
      renderLog();
      app.changed();
    });
  }

  function setDue(date, how) {
    current.dueAt = date ? date.toISOString() : null;
    current.alerted = { ...(current.alerted || {}), due: null };
    appendLog(current, 'due date', date ? formatStamp(date) : 'cleared');
    f.due.value = toLocalInput(date);
    refresh();
    app.changed();
    if (how) toast(`Due ${formatDue(date, new Date())}`);
  }
  f.due.addEventListener('change', () => setDue(fromLocalInput(f.due.value)));
  $('#due-today').addEventListener('click', () => setDue(todayAt(new Date(), '17:00'), true));
  $('#due-tomorrow').addEventListener('click', () => setDue(tomorrowAt(new Date(), '17:00'), true));
  $('#due-default').addEventListener('click', () => {
    const s = app.state.settings;
    setDue(defaultDue(new Date(), { days: s.defaultDueWorkingDays, time: s.defaultDueTime, workingDays: s.workingDays }), true);
  });
  const dueBtn = $('#due-default');
  app.onSettingsChanged.push(() => {
    const n = app.state.settings.defaultDueWorkingDays;
    dueBtn.textContent = `+${n} working day${n === 1 ? '' : 's'}`;
  });

  $('#btn-delete').addEventListener('click', async () => {
    const ok = await confirmDialog('Delete this task?', `"${displayTitle(current)}" and its notes will be removed. This can't be undone.`, { okLabel: 'Delete', danger: true });
    if (!ok) return;
    app.deleteTask(current.id);
  });

  // ----- header click-to-copy -----
  for (const id of ['#d-phone', '#d-email']) {
    $(id).addEventListener('click', async (e) => {
      const value = e.currentTarget.dataset.copy;
      if (!value) return;
      await copyText(value);
      toast(`Copied ${value}`);
    });
  }

  // ----- action buttons -----
  const act = (fn, message) => {
    editor.flush();
    fn(current, new Date());
    editor.setHtml(current.notesHtml);
    editor.scrollToEnd();
    refresh();
    app.changed();
    if (message) toast(message);
  };
  $('#act-copy-plain').addEventListener('click', () => editor.copyPlain());
  $('#act-copy-formatted').addEventListener('click', () => editor.copyFormatted());
  $('#act-no-answer').addEventListener('click', () => act(recordNoAnswer, 'Added: called, no answer'));
  $('#act-email-sent').addEventListener('click', () => act(recordEmailSent, 'Added: email sent'));
  $('#act-email-received').addEventListener('click', () => act(recordEmailReceived, 'Added: email received'));
  $('#act-call-back').addEventListener('click', async () => {
    app.alerts.requestPermission();
    const at = await askCallBackTime();
    if (!at) return;
    act((t, now) => setCallBack(t, at, now), `Call back set for ${formatDue(at, new Date())}`);
  });
  $('#act-done').addEventListener('click', () => {
    editor.flush();
    const task = current;
    completeTask(task, new Date());
    app.changed();
    app.select(null);
    toast('Done. Moved to History.');
  });
  $('#act-reopen').addEventListener('click', () => {
    const id = current.id;
    reopenTask(current, new Date());
    app.changed();
    app.showView('tasks');
    app.select(id);
    toast('Reopened');
  });

  async function askCallBackTime() {
    const now = new Date();
    const input = el('input', { type: 'datetime-local', class: 'input', value: toLocalInput(addMinutes(now, 60)), 'aria-label': 'Call back time' });
    const preview = el('p', { class: 'hint' });
    const update = () => {
      const d = fromLocalInput(input.value);
      preview.textContent = d ? `Call back ${formatDue(d, new Date())}` : 'Pick a time.';
    };
    input.addEventListener('input', update);
    const quick = el('div', { class: 'quick' });
    const pick = (label, date) => quick.append(el('button', {
      type: 'button', class: 'btn small', text: label,
      onclick: () => { input.value = toLocalInput(date()); update(); },
    }));
    pick('+30 min', () => addMinutes(new Date(), 30));
    pick('+1 hour', () => addMinutes(new Date(), 60));
    pick('+2 hours', () => addMinutes(new Date(), 120));
    pick('Tomorrow 9 AM', () => tomorrowAt(new Date(), '09:00'));
    update();
    const body = el('div', { class: 'dlg-body' }, quick, el('label', {}, 'Call back at', input), preview);
    let chosen = null;
    const v = await openDialog({
      title: 'Call back',
      body,
      buttons: [{ label: 'Cancel', value: false }, { label: 'Set call back', value: true, kind: 'primary' }],
      onOpen: () => input.focus(),
      validate: () => {
        chosen = fromLocalInput(input.value);
        if (!chosen) { preview.textContent = 'Pick a time.'; return false; }
        return true;
      },
    });
    return v === true ? chosen : null;
  }

  return {
    show,
    refresh,
    flush: () => editor.flush(),
    get current() { return current; },
  };
}
