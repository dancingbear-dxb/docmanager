// Left panel: open tasks, sorted overdue first, then due soonest, then priority, with search, filters and tags.

import { visibleOpenTasks, isOverdue, displayTitle, PRIORITY_LABEL, FILTERS, allTags, isHiddenRecall, isOpen } from './model.js';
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
    if (isHiddenRecall(task, now)) sub.append(el('span', { text: `Shows ${formatDay(new Date(task.showFrom))}` }));
  }
  if (task.tags && task.tags.length) {
    sub.append(el('span', { class: 'row-tags' }, task.tags.map((t) => el('span', { class: 'tag', text: t }))));
  }
  main.append(sub);
  row.append(main);
  return row;
}

function renderFilters(app, now) {
  const host = document.getElementById('filters');
  const f = app.listFilter;
  const open = app.state.tasks.filter(isOpen);
  host.replaceChildren();
  for (const [key, label] of Object.entries(FILTERS)) {
    const n = key === 'all' ? null : visibleOpenTasks(open, now, { filter: key }).length;
    host.append(el('button', {
      type: 'button',
      class: `chip${f.filter === key ? ' active' : ''}`,
      'aria-pressed': f.filter === key ? 'true' : 'false',
      text: n ? `${label} ${n}` : label,
      onclick: () => app.setFilter(f.filter === key ? 'all' : key),
    }));
  }
  const sel = document.getElementById('tag-filter');
  const tags = allTags(app.state.tasks);
  if (f.tag && !tags.includes(f.tag)) f.tag = '';
  sel.replaceChildren(el('option', { value: '', text: 'All tags' }), ...tags.map((t) => el('option', { value: t, text: t })));
  sel.value = f.tag;
}

export function renderTaskList(app) {
  const host = document.getElementById('task-list');
  const now = new Date();
  renderFilters(app, now);
  const f = app.listFilter;
  const tasks = visibleOpenTasks(app.state.tasks, now, f);
  const scroll = host.scrollTop;
  host.replaceChildren();
  app.visibleIds = tasks.map((t) => t.id);
  if (!tasks.length) {
    const filtered = f.filter !== 'all' || f.tag || f.query.trim();
    host.append(el('p', { class: 'list-empty' },
      filtered ? 'No tasks match. ' : 'No open tasks. Press New task to add one.',
      filtered ? el('button', { type: 'button', class: 'link', text: 'Show all', onclick: () => app.clearFilters() }) : null));
    return;
  }
  for (const t of tasks) {
    host.append(taskRow(t, { selected: t.id === app.selectedId, now, onSelect: (id) => app.select(id) }));
  }
  host.scrollTop = scroll;
}
