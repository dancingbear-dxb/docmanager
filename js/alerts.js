// Call-back and due-time alerts: a Windows notification plus an in-app banner.
// Alerts can only fire while DocManager is open (minimised is fine). Anything missed while it was
// closed is listed when it is next unlocked.
// While the app is locked only the alert times are kept in memory (no names), so a locked app
// can still say "a call-back is due, unlock to see who".

import { dueAlerts, markAlerted, displayTitle, isOpen } from './model.js';
import { formatTime, formatDue } from './dates.js';
import { banner, removeBanner } from './ui.js';

const CHECK_EVERY_MS = 20000;

export function initAlerts(app) {
  let lockedSchedule = []; // [{ at: ms, kind }]
  let lockedFired = new Set();

  function notify(title, body, onClick) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try {
      const n = new Notification(title, { body, icon: 'icons/icon-192.png', tag: `dm-${title}-${body}`, requireInteraction: true });
      n.onclick = () => { window.focus(); onClick?.(); n.close(); };
    } catch { /* some setups block page notifications */ }
  }

  function describe(alert) {
    const name = displayTitle(alert.task);
    return alert.kind === 'callBack'
      ? { title: `Call back: ${name}`, body: `Call back was set for ${formatTime(new Date(alert.at))}.` }
      : { title: `Due: ${name}`, body: `This task was due ${formatDue(new Date(alert.at), new Date())}.` };
  }

  function showAlert(alert) {
    const { title, body } = describe(alert);
    const id = alert.task.id;
    banner(`alert-${id}-${alert.kind}`, {
      text: `${title}. ${body}`,
      kind: 'alert',
      actions: [{ label: 'Open', onClick: (remove) => { remove(); app.showView('tasks'); app.select(id); } }],
    });
    notify(title, body, () => { app.showView('tasks'); app.select(id); });
  }

  function check() {
    const now = new Date();
    if (!app.unlocked) {
      for (const item of lockedSchedule) {
        const key = `${item.kind}-${item.at}`;
        if (item.at <= now.getTime() && !lockedFired.has(key)) {
          lockedFired.add(key);
          const what = item.kind === 'callBack' ? 'A call-back' : 'A task';
          banner('locked-alert', { text: `${what} is due. Unlock to see which.`, kind: 'alert', container: '#lock-banners' });
          notify('DocManager', `${what} is due. Unlock DocManager to see which.`);
        }
      }
      return;
    }
    const alerts = dueAlerts(app.state, now);
    if (!alerts.length) return;
    alerts.forEach((a) => { markAlerted(a); showAlert(a); });
    app.changed();
  }

  /** On unlock: list anything that came due while DocManager was closed or locked, in one banner. */
  function onUnlock() {
    removeBanner('locked-alert', '#lock-banners');
    const alerts = dueAlerts(app.state, new Date());
    lockedSchedule = [];
    lockedFired = new Set();
    if (!alerts.length) return;
    alerts.forEach(markAlerted);
    if (alerts.length <= 3) {
      alerts.forEach(showAlert);
    } else {
      const callBacks = alerts.filter((a) => a.kind === 'callBack').length;
      banner('missed', {
        text: `While DocManager was closed: ${alerts.length - callBacks} task${alerts.length - callBacks === 1 ? '' : 's'} came due and ${callBacks} call-back${callBacks === 1 ? '' : 's'} passed. They're at the top of the list.`,
        kind: 'alert',
      });
      notify('DocManager', `${alerts.length} alerts came due while DocManager was closed.`);
    }
    app.changed();
  }

  /** On lock: keep only the upcoming alert times, nothing that names a patient. */
  function onLock(state) {
    lockedSchedule = [];
    lockedFired = new Set();
    if (!state) return;
    const now = Date.now();
    for (const t of state.tasks) {
      if (!isOpen(t)) continue;
      if (t.callBackAt && t.alerted?.callBack !== t.callBackAt && new Date(t.callBackAt).getTime() > now) {
        lockedSchedule.push({ at: new Date(t.callBackAt).getTime(), kind: 'callBack' });
      }
      if (t.dueAt && t.alerted?.due !== t.dueAt && new Date(t.dueAt).getTime() > now) {
        lockedSchedule.push({ at: new Date(t.dueAt).getTime(), kind: 'due' });
      }
    }
  }

  /** Ask once for permission to show Windows notifications (needs a click, so call it from a button). */
  async function requestPermission() {
    if (!('Notification' in window)) return 'unsupported';
    if (Notification.permission === 'default') {
      try { await Notification.requestPermission(); } catch { /* ignore */ }
    }
    removeBanner('notify-off');
    return Notification.permission;
  }

  function permissionBanner() {
    if (!('Notification' in window) || Notification.permission !== 'default') return;
    banner('notify-off', {
      text: 'Turn on Windows notifications so call-back alerts pop up even when DocManager is minimised.',
      kind: 'info',
      actions: [{ label: 'Turn on', onClick: async (remove) => { await requestPermission(); remove(); } }],
    });
  }

  setInterval(check, CHECK_EVERY_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });

  return { check, onUnlock, onLock, requestPermission, permissionBanner, notify };
}
