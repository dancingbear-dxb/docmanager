// Right panel: large header, fields, notes editor, action buttons and activity log.

import {
  displayTitle, isOverdue, PRIORITY_LABEL, appendLog, recordNoAnswer, recordEmailSent, recordEmailReceived,
  setCallBack, completeTask, reopenTask, addTag, removeTag, allTags, duplicateUrnTasks, noAnswerSuggestion,
  snoozeTask, recallDue, setRecall, pushUndo, isHiddenRecall, recordRecordsRequest,
} from './model.js';
import { emailTemplateDialog, reformatDialog, recordsRequestCheck } from './tools.js';
import { fillRecordsRequest, mailtoUrl } from './templates.js';
import {
  formatDue, formatStamp, toLocalInput, fromLocalInput, todayAt, tomorrowAt, defaultDue, addMinutes,
} from './dates.js';
import { formatPhone } from './phone.js';
import { createEditor, copyText } from './editor.js';
import { el, $, toast, openDialog } from './ui.js';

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
    if (isHiddenRecall(t, now)) badges.append(el('span', { class: 'badge', text: `Recall: shows in the list ${formatDue(new Date(t.showFrom), now)}` }));
    renderTags();
    renderWarnings();
  }

  function renderTags() {
    const t = current;
    const host = $('#d-tags');
    host.replaceChildren();
    for (const tag of t.tags || []) {
      host.append(el('span', { class: 'tag big' }, tag,
        el('button', {
          type: 'button', class: 'tag-x', 'aria-label': `Remove tag ${tag}`, text: '×',
          onclick: () => { undoable('Remove tag'); removeTag(current, tag); refresh(); app.changed(); },
        })));
    }
    const listId = 'tag-options';
    const input = el('input', { class: 'input tag-input', list: listId, placeholder: '+ Tag', 'aria-label': 'Add a tag', maxlength: '30' });
    const options = el('datalist', { id: listId }, allTags(app.state.tasks).filter((x) => !(t.tags || []).includes(x)).map((x) => el('option', { value: x })));
    const add = () => {
      const v = input.value.trim();
      if (!v) return;
      undoable('Add tag');
      if (addTag(current, v)) { app.changed(); refresh(); $('#d-tags .tag-input')?.focus(); } else { input.value = ''; }
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    input.addEventListener('change', add);
    host.append(input, options);
  }

  function renderWarnings() {
    const t = current;
    const host = $('#d-warnings');
    host.replaceChildren();
    if (!t.completedAt) {
      const dups = duplicateUrnTasks(app.state.tasks, t.patient.urn, t.id);
      if (dups.length) {
        host.append(el('div', { class: 'banner warn' },
          el('span', { class: 'banner-text', text: `Another open task has this URN: ${dups.map(displayTitle).join('; ')}` }),
          el('button', { type: 'button', class: 'btn small', text: 'Open it', onclick: () => { app.clearFilters(); app.select(dups[0].id); } })));
      }
      const tip = noAnswerSuggestion(t, app.state.settings);
      if (tip) {
        host.append(el('div', { class: 'banner info' },
          el('span', { class: 'banner-text', text: tip }),
          el('button', { type: 'button', class: 'btn small', text: 'Email template…', onclick: () => emailFromTemplate() })));
      }
    }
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
    $('#f-recall').value = String(recallLead(t));
  }

  function recallLead(t) {
    if (!t.showFrom || !t.dueAt) return 0;
    const due = new Date(t.dueAt);
    const show = new Date(t.showFrom);
    const days = Math.round((new Date(due.getFullYear(), due.getMonth(), due.getDate()) - show) / 86400000);
    return [7, 14, 30].includes(days) ? days : 0;
  }

  function renderButtons() {
    const done = !!current.completedAt;
    $('#act-done').hidden = done;
    $('#act-reopen').hidden = !done;
    $('#snooze').hidden = done;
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
      undoable('Priority');
      current.priority = r.value;
      appendLog(current, 'priority', PRIORITY_LABEL[r.value]);
      renderHeader();
      renderLog();
      app.changed();
    });
  }

  function setDue(date, how, { remember = true } = {}) {
    if (remember) undoable('Due date');
    current.dueAt = date ? date.toISOString() : null;
    current.alerted = { ...(current.alerted || {}), due: null };
    appendLog(current, 'due date', date ? formatStamp(date) : 'cleared');
    f.due.value = toLocalInput(date);
    // Keep a recall's lead time in step with the new due date.
    const lead = Number($('#f-recall').value);
    if (lead && date) setRecall(current, lead);
    if (!date && current.showFrom) setRecall(current, 0);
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
  // Recalls: a due date months ahead, hidden from the list until shortly before.
  for (const b of document.querySelectorAll('#recall-buttons [data-months]')) {
    b.addEventListener('click', () => {
      const sel = $('#f-recall');
      if (sel.value === '0') sel.value = '14';
      const s = app.state.settings;
      setDue(recallDue(new Date(), Number(b.dataset.months), s), false);
      toast(`Recall due ${formatDue(new Date(current.dueAt), new Date())}. It shows in the list ${sel.value} days before.`, 4000);
      app.renderLists();
    });
  }
  $('#f-recall').addEventListener('change', () => {
    undoable('Recall');
    setRecall(current, Number($('#f-recall').value));
    refresh();
    app.changed();
  });

  const dueBtn = $('#due-default');
  app.onSettingsChanged.push(() => {
    const n = app.state.settings.defaultDueWorkingDays;
    dueBtn.textContent = `+${n} working day${n === 1 ? '' : 's'}`;
  });

  $('#btn-delete').addEventListener('click', () => {
    editor.flush();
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

  // ----- undo -----
  function undoable(label) {
    if (!current) return;
    editor.flush();
    pushUndo(app.state, label, current);
  }
  const undoAction = { label: 'Undo', onClick: () => app.undo() };

  // ----- action buttons -----
  const act = (label, fn, message) => {
    if (!current) return;
    undoable(label);
    fn(current, new Date());
    editor.setHtml(current.notesHtml);
    editor.scrollToEnd();
    refresh();
    app.changed();
    if (message) toast(message, 2200, undoAction);
  };
  $('#act-copy-plain').addEventListener('click', () => editor.copyPlain());
  $('#act-copy-formatted').addEventListener('click', () => editor.copyFormatted());
  const actions = {
    noAnswer: () => act('No answer', recordNoAnswer, 'Added: called, no answer'),
    emailSent: () => act('Email sent', (t, now) => recordEmailSent(t, now), 'Added: email sent'),
    emailReceived: () => act('Email received', recordEmailReceived, 'Added: email received'),
    callBack: async () => {
      if (!current) return;
      app.alerts.requestPermission();
      const at = await askCallBackTime();
      if (!at) return;
      act('Call back', (t, now) => setCallBack(t, at, now), `Call back set for ${formatDue(at, new Date())}`);
    },
    done: () => {
      if (!current || current.completedAt) return;
      undoable('Done');
      completeTask(current, new Date());
      app.changed();
      app.select(null);
      toast('Done. Moved to History.', 2200, undoAction);
    },
    snooze: (kind) => {
      if (!current || current.completedAt) return;
      act('Snooze', (t, now) => snoozeTask(t, kind, now, app.state.settings), null);
      f.due.value = toLocalInput(new Date(current.dueAt));
      toast(`Snoozed to ${formatDue(new Date(current.dueAt), new Date())}`, 2200, undoAction);
    },
    template: () => emailFromTemplate(),
    records: () => emailMedicalRecords(),
    reformat: () => reformatIntoNotes(),
  };
  $('#act-no-answer').addEventListener('click', actions.noAnswer);
  $('#act-email-sent').addEventListener('click', actions.emailSent);
  $('#act-email-received').addEventListener('click', actions.emailReceived);
  $('#act-call-back').addEventListener('click', actions.callBack);
  $('#act-done').addEventListener('click', actions.done);
  $('#act-template').addEventListener('click', actions.template);
  $('#act-reformat').addEventListener('click', actions.reformat);
  $('#act-records').addEventListener('click', actions.records);

  // "Email results to patient": a ready-made request to medical records, opened in the mail app.
  // It can't send by itself; the email opens and the user presses Send.
  async function emailMedicalRecords() {
    if (!current) return;
    const task = current;
    editor.flush();
    const ok = await recordsRequestCheck(app, task);
    if (!ok || current !== task) return;
    const mail = fillRecordsRequest(task, app.state.settings);
    const a = el('a', { href: mailtoUrl(mail), hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
    act('Results request', recordRecordsRequest, 'Email to medical records opened. Press Send in your mail app.');
  }
  for (const b of document.querySelectorAll('#snooze [data-snooze]')) {
    b.addEventListener('click', () => actions.snooze(b.dataset.snooze));
  }

  async function emailFromTemplate() {
    if (!current) return;
    const task = current;
    editor.flush();
    const r = await emailTemplateDialog(app, task);
    if (!r || current !== task) return;
    if (!task.patient.email && r.to) task.patient.email = r.to;
    act('Email sent', (t, now) => recordEmailSent(t, now, r.template),
      r.how === 'copy' ? 'Email text copied and noted as sent' : 'Opened in your mail app and noted as sent');
  }

  async function reformatIntoNotes() {
    if (!current) return;
    const task = current;
    editor.flush();
    const r = await reformatDialog();
    if (!r || current !== task) return;
    act('Reformat results', (t) => {
      const html = (t.notesHtml || '').trim();
      t.notesHtml = html ? `${html}<div><br></div>${r.html}` : r.html;
      appendLog(t, 'results added', `${r.recognised} lines, ${r.abnormal} flagged`);
    }, 'Results added to the notes');
  }

  $('#act-reopen').addEventListener('click', () => {
    undoable('Reopen');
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
    actions,
    flush: () => editor.flush(),
    get current() { return current; },
  };
}
