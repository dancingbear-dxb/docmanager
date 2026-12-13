// Keyboard shortcuts. Alt+letter keys are used because Chrome keeps Ctrl+N, Ctrl+T and Ctrl+W for itself.
// The full list is in tools.js (SHORTCUTS) and shows with "?" or the keyboard button.

import { shortcutsDialog } from './tools.js';

const isEditable = (node) => !!node && (node.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName));

export function initShortcuts(app) {
  document.addEventListener('keydown', (e) => {
    if (!app.unlocked || e.defaultPrevented) return;
    if (document.querySelector('dialog[open]')) return; // dialogs handle their own keys (Esc closes)
    const inField = isEditable(document.activeElement);
    const d = app.detail.actions;
    const hasTask = !!app.detail.current;
    let handled = true;

    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      switch (e.code) {
        case 'KeyN': app.newTask(); break;
        case 'KeyV': app.newFromPaste(); break;
        case 'KeyL': app.lock(); break;
        case 'ArrowUp': case 'ArrowDown': moveSelection(app, e.code === 'ArrowUp' ? -1 : 1); break;
        case 'KeyD': if (hasTask) d.done(); break;
        case 'KeyA': if (hasTask) d.noAnswer(); break;
        case 'KeyS': if (hasTask) d.emailSent(); break;
        case 'KeyR': if (hasTask) d.emailReceived(); break;
        case 'KeyB': if (hasTask) d.callBack(); break;
        case 'KeyT': if (hasTask) d.template(); break;
        case 'KeyP': if (hasTask) d.reformat(); break;
        case 'KeyM': if (hasTask) d.records(); break;
        case 'Digit1': if (hasTask) d.snooze('1d'); break;
        case 'Digit2': if (hasTask) d.snooze('2d'); break;
        case 'Digit3': if (hasTask) d.snooze('1w'); break;
        default: handled = false;
      }
    } else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'KeyF') {
      app.showView('tasks');
      const box = document.getElementById('task-search');
      box.focus();
      box.select();
    } else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'KeyZ' && !inField) {
      app.undo();
    } else if (e.key === '?' && !inField && !e.ctrlKey && !e.altKey) {
      shortcutsDialog();
    } else {
      handled = false;
    }
    if (handled) e.preventDefault();
  });
}

function moveSelection(app, step) {
  const ids = app.view === 'tasks'
    ? app.visibleIds
    : [...document.querySelectorAll('#history-list .row')].map((r) => r.dataset.id);
  if (!ids.length) return;
  const i = ids.indexOf(app.selectedId);
  const next = i < 0 ? (step > 0 ? 0 : ids.length - 1) : Math.min(ids.length - 1, Math.max(0, i + step));
  app.select(ids[next]);
  document.querySelector(`.row[data-id="${CSS.escape(ids[next])}"]`)?.scrollIntoView({ block: 'nearest' });
}
