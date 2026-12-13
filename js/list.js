// Left panel: open tasks, sorted overdue first, then due soonest, then priority.

import { sortOpenTasks, isOverdue, displayTitle, PRIORITY_LABEL } from './model.js';
import { formatDue, formatTime, formatDay, sameDay } from './dates.js';
import { el } from './ui.js';

export function taskRow(task, { selected, now, onSelect, showCompleted = false }) {
  const overdue = isOverdue(task, now);
  const row = el('button', {
    type: 'button',
    role: 'option',
    class: `row prio-${task.priority}${overdue ? ' overdue' : ''}${selected ? ' selected' : ''}`,
    'aria-selected': selected ? 'true' : 'false',
    'aria-label': `${displayTitle(task)}, ${PRIORITY_LABEL[task.priority]} priority${overdue ? ', overdue' : ''}`,
    dataset: { id: task.id },
    onclick: () => onSelect(task.id),
  });
  row.append(el('span', { class: 'row-bar', 'aria-hidden': 'true' }));
  const main = el('span', { class: 'row-main' });
  main.append(el('span', { class: 'row-title', text: displayTitle(task) }));
  const sub = el('span', { class: 'row-sub' });
  const urn = (task.patient?.urn || '').trim();
  if (urn && (task.title || '').trim()) sub.append(el('span', { text: `URN ${urn}` }));
  if (showCompleted && task.completedAt) {
    sub.append(el('span', { text: `Done ${formatDue(new Date(task.completedAt), now)}` }));
  } else {
    if (overdue) sub.append(el('span', { class: 'overdue-label', text: 'Overdue' }));
    if (task.dueAt) sub.append(el('span', { text: `Due ${formatDue(new Date(task.dueAt), now)}` }));
    if (task.callBackAt && new Date(task.callBackAt) > now) {
      const cb = new Date(task.callBackAt);
      sub.append(el('span', { text: `☎ ${sameDay(cb, now) ? formatTime(cb) : formatDay(cb) + ' ' + formatTime(cb)}` }));
    }
    if (task.noAnswerCount) sub.append(el('span', { text: `Called ${task.noAnswerCount}×` }));
  }
  main.append(sub);
  row.append(main);
  return row;
}

export function renderTaskList(app) {
  const host = document.getElementById('task-list');
  const now = new Date();
  const tasks = sortOpenTasks(app.state.tasks, now);
  document.getElementById('count-open').textContent = tasks.length ? `(${tasks.length})` : '';
  const scroll = host.scrollTop;
  host.replaceChildren();
  if (!tasks.length) {
    host.append(el('p', { class: 'list-empty', text: 'No open tasks. Press New task to add one.' }));
    return;
  }
  for (const t of tasks) {
    host.append(taskRow(t, { selected: t.id === app.selectedId, now, onSelect: (id) => app.select(id) }));
  }
  host.scrollTop = scroll;
}
