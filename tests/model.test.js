import { test, equal, assert } from './harness.js';
import {
  newTask, defaultState, displayTitle, sortOpenTasks, isOverdue, recordNoAnswer, recordEmailSent,
  recordEmailReceived, setCallBack, completeTask, reopenTask, archiveSweep, migrate, dueAlerts, markAlerted,
  matchesSearch, completedTasks, backupDue, addNoteLine,
} from '../js/model.js';

const at = (day, h = 10, m = 0) => new Date(2026, 11, day, h, m);

test('model: new task defaults', () => {
  const t = newTask(at(10));
  equal(t.priority, 'medium');
  equal(new Date(t.dueAt).getTime(), at(14, 17).getTime());
  equal(t.patient, { name: '', urn: '', phone: '', email: '' });
  equal(t.log[0].action, 'created');
});

test('model: display title fallbacks', () => {
  const t = newTask(at(10));
  equal(displayTitle(t), 'Untitled task');
  t.patient.name = 'Test Patient';
  equal(displayTitle(t), 'Test Patient');
  t.patient.urn = 'TEST-0001';
  equal(displayTitle(t), 'Test Patient (TEST-0001)');
  t.title = 'Repeat bloods';
  equal(displayTitle(t), 'Repeat bloods');
});

test('model: sort overdue, then due soonest, then priority', () => {
  const now = at(14, 12);
  const mk = (title, due, priority = 'medium') => ({ ...newTask(at(10)), title, dueAt: due.toISOString(), priority });
  const tasks = [
    mk('later low', at(16), 'low'),
    mk('later high', at(16), 'high'),
    mk('soon', at(15)),
    mk('overdue old', at(11)),
    mk('overdue new', at(14, 9)),
    { ...mk('no due', at(15)), dueAt: null },
    { ...mk('done', at(11)), completedAt: at(13).toISOString() },
  ];
  equal(sortOpenTasks(tasks, now).map((t) => t.title), ['overdue old', 'overdue new', 'soon', 'later high', 'later low', 'no due']);
});

test('model: overdue', () => {
  const t = newTask(at(10));
  equal(isOverdue(t, at(14, 16, 59)), false);
  equal(isOverdue(t, at(14, 17, 1)), true);
  t.completedAt = at(14).toISOString();
  equal(isOverdue(t, at(20)), false);
});

test('model: action lines go at the end of the notes and in the log', () => {
  const t = newTask(at(13, 9));
  t.notesHtml = '<div>Hb 120 g/L</div>';
  recordNoAnswer(t, at(13, 11, 42));
  recordEmailSent(t, at(13, 11, 50));
  recordEmailReceived(t, at(13, 12, 5));
  setCallBack(t, at(13, 14, 30), at(13, 12, 10));
  setCallBack(t, at(15, 9), at(13, 12, 11));
  equal(t.notesHtml,
    '<div>Hb 120 g/L</div>'
    + '<div>[13 Dec 2026 11:42] Called, no answer.</div>'
    + '<div>[13 Dec 2026 11:50] Email sent.</div>'
    + '<div>[13 Dec 2026 12:05] Email received from patient.</div>'
    + '<div>[13 Dec 2026 12:10] Call back arranged for 14:30.</div>'
    + '<div>[13 Dec 2026 12:11] Call back arranged for Tue 15 Dec 09:00.</div>');
  equal(t.noAnswerCount, 1);
  equal(t.log.map((l) => l.action), ['created', 'no answer', 'email sent', 'email received', 'call back set', 'call back set']);
  equal(new Date(t.callBackAt).getTime(), at(15, 9).getTime());
});

test('model: note lines are escaped', () => {
  const t = newTask(at(13));
  addNoteLine(t, '<b>x</b> & y');
  equal(t.notesHtml, '<div>&lt;b&gt;x&lt;/b&gt; &amp; y</div>');
});

test('model: done, history, reopen', () => {
  const s = defaultState(at(10));
  const a = newTask(at(10)); const b = newTask(at(10));
  s.tasks.push(a, b);
  completeTask(a, at(11));
  completeTask(b, at(12));
  equal(sortOpenTasks(s.tasks).length, 0);
  equal(completedTasks(s.tasks).map((t) => t.id), [b.id, a.id]);
  reopenTask(a, at(13));
  equal(sortOpenTasks(s.tasks, at(13)).map((t) => t.id), [a.id]);
  equal(a.log.at(-1).action, 'reopened');
});

test('model: archive after 14 days', () => {
  const s = defaultState(at(1));
  const t = newTask(at(1));
  s.tasks.push(t);
  completeTask(t, new Date(2026, 11, 1, 10));
  equal(archiveSweep(s, new Date(2026, 11, 15, 9)), 0);
  equal(archiveSweep(s, new Date(2026, 11, 15, 10)), 1);
  assert(t.archivedAt, 'should be archived');
  s.settings.archiveAfterDays = 21;
  const u = newTask(at(1)); completeTask(u, at(1)); s.tasks.push(u);
  equal(archiveSweep(s, at(20)), 0);
});

test('model: migrate fills defaults and keeps data', () => {
  const old = { tasks: [{ id: 'x', title: 'Old', priority: 'urgent' }], settings: { textSize: 1.3 } };
  const { state, migrated } = migrate(old);
  equal(migrated, false);
  equal(state.settings.textSize, 1.3);
  equal(state.settings.archiveAfterDays, 14);
  equal(state.tasks[0].priority, 'medium');
  equal(state.tasks[0].patient.urn, '');
});

test('model: migrate refuses newer schema', () => {
  let threw = false;
  try { migrate({ schemaVersion: 99 }); } catch { threw = true; }
  equal(threw, true);
});

test('model: alerts fire once and re-arm when rescheduled', () => {
  const s = defaultState(at(10));
  const t = newTask(at(10));
  t.dueAt = at(16).toISOString();
  s.tasks.push(t);
  setCallBack(t, at(13, 14, 30), at(13, 10));
  equal(dueAlerts(s, at(13, 14, 29)).length, 0);
  const due = dueAlerts(s, at(13, 14, 31));
  equal(due.map((a) => a.kind), ['callBack']);
  due.forEach(markAlerted);
  equal(dueAlerts(s, at(13, 15)).length, 0);
  setCallBack(t, at(13, 16), at(13, 15));
  equal(dueAlerts(s, at(13, 16, 1)).map((a) => a.kind), ['callBack']);
  equal(dueAlerts(s, at(16, 10)).map((a) => a.kind), ['callBack', 'due']);
  completeTask(t, at(16, 11));
  equal(dueAlerts(s, at(17)).length, 0);
});

test('model: search', () => {
  const t = newTask(at(10), undefined, { title: 'Bloods', patient: { name: 'Test Patient', urn: 'TEST-0042' } });
  t.notesHtml = '<div>Ferritin <span style="color:red">8</span> low</div>';
  equal(matchesSearch(t, 'test-0042'), true);
  equal(matchesSearch(t, 'ferritin low'), true);
  equal(matchesSearch(t, 'potassium'), false);
});

test('model: backup reminder', () => {
  const s = defaultState(at(1));
  equal(backupDue(s, at(2)), false);
  s.tasks.push(newTask(at(1)));
  equal(backupDue(s, at(2)), true);
  s.settings.lastBackupAt = at(2).toISOString();
  equal(backupDue(s, at(8)), false);
  equal(backupDue(s, at(9)), true);
});
