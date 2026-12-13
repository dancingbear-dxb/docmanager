// History: completed tasks, newest first, searchable. Archived ones are listed under their own heading.

import { completedTasks, matchesSearch } from './model.js';
import { taskRow } from './list.js';
import { el } from './ui.js';

export function renderHistory(app) {
  const host = document.getElementById('history-list');
  const query = document.getElementById('history-search').value;
  const now = new Date();
  const done = completedTasks(app.state.tasks).filter((t) => matchesSearch(t, query));
  const recent = done.filter((t) => !t.archivedAt);
  const archived = done.filter((t) => t.archivedAt);
  host.replaceChildren();
  if (!done.length) {
    host.append(el('p', { class: 'list-empty', text: query ? 'Nothing matches that search.' : 'Completed tasks will appear here.' }));
    return;
  }
  const add = (t) => host.append(taskRow(t, {
    selected: t.id === app.selectedId, now, showCompleted: true, onSelect: (id) => app.select(id),
  }));
  if (recent.length) {
    host.append(el('h3', { class: 'list-heading', text: 'Recently completed' }));
    recent.forEach(add);
  }
  if (archived.length) {
    host.append(el('h3', { class: 'list-heading', text: `Archived (completed more than ${app.state.settings.archiveAfterDays} days ago)` }));
    archived.forEach(add);
  }
}
