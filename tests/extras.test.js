import { test, equal, assert } from './harness.js';
import {
  newTask, defaultState, defaultSettings, duplicateUrnTasks, visibleOpenTasks, allTags, addTag, removeTag,
  snoozeDate, snoozeTask, recallDue, setRecall, daySummary, summaryText, noAnswerSuggestion, recordNoAnswer,
  pushUndo, applyUndo, completeTask, activityLog, matchesSearch, migrate, backupDue,
} from '../js/model.js';
import { defaultTemplates, firstNameOf, displayName, fillTemplate, mailtoUrl } from '../js/templates.js';

const at = (day, h = 10, m = 0) => new Date(2026, 11, day, h, m); // December 2026; 14th is a Monday
const task = (fields = {}, now = at(10)) => {
  const t = newTask(now, defaultSettings(), {});
  Object.assign(t, fields.top || {});
  Object.assign(t.patient, fields.patient || {});
  return t;
};

test('extras: duplicate URN ignores case, spaces, itself and done tasks', () => {
  const a = task({ patient: { urn: 'TST 1001' } });
  const b = task({ patient: { urn: 'tst1001' } });
  const c = task({ patient: { urn: 'TST1001' } });
  completeTask(c, at(10));
  const d = task({ patient: { urn: 'TST2002' } });
  const dup = duplicateUrnTasks([a, b, c, d], 'TST1001', a.id);
  equal(dup.map((t) => t.id), [b.id]);
  equal(duplicateUrnTasks([a, b], '', null), []);
});

test('extras: filters overdue, due today, high', () => {
  const now = at(15, 12);
  const over = task({ top: { dueAt: at(14, 17).toISOString() } });
  const today = task({ top: { dueAt: at(15, 17).toISOString() } });
  const high = task({ top: { dueAt: at(18, 17).toISOString(), priority: 'high' } });
  const all = [over, today, high];
  equal(visibleOpenTasks(all, now).length, 3);
  equal(visibleOpenTasks(all, now, { filter: 'overdue' }).map((t) => t.id), [over.id]);
  equal(visibleOpenTasks(all, now, { filter: 'today' }).map((t) => t.id), [today.id]);
  equal(visibleOpenTasks(all, now, { filter: 'high' }).map((t) => t.id), [high.id]);
});

test('extras: recalls hidden until their show date, listed under Recalls', () => {
  const now = at(15, 12);
  const r = task({ top: { dueAt: new Date(2027, 5, 15, 17).toISOString() } });
  const show = setRecall(r, 14, now);
  equal([show.getFullYear(), show.getMonth(), show.getDate()], [2027, 5, 1]);
  const normal = task();
  equal(visibleOpenTasks([r, normal], now).map((t) => t.id), [normal.id]);
  equal(visibleOpenTasks([r, normal], now, { filter: 'recalls' }).map((t) => t.id), [r.id]);
  equal(visibleOpenTasks([r, normal], new Date(2027, 5, 1, 8)).length, 2);
  setRecall(r, 0, now);
  equal(r.showFrom, null);
});

test('extras: recall due N months ahead on a working day at the default time', () => {
  const d = recallDue(at(15), 6); // 15 Jun 2027 is a Tuesday
  equal([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()], [2027, 5, 15, 17]);
  const e = recallDue(new Date(2026, 7, 31, 9), 1); // 30 Sep 2026 (no 31st), a Wednesday
  equal([e.getMonth(), e.getDate()], [8, 30]);
  const w = recallDue(new Date(2026, 10, 13, 9), 1); // 13 Dec 2026 is a Sunday -> Monday 14th
  equal(w.getDate(), 14);
});

test('extras: tags add, dedupe, remove, search and filter', () => {
  const t = task();
  assert(addTag(t, ' Bloods '));
  assert(!addTag(t, 'bloods'));
  assert(addTag(t, 'Skin check'));
  equal(t.tags, ['Bloods', 'Skin check']);
  assert(matchesSearch(t, 'skin'));
  equal(visibleOpenTasks([t, task()], at(10), { tag: 'bloods' }).length, 1);
  removeTag(t, 'Bloods');
  equal(t.tags, ['Skin check']);
  assert(allTags([t]).includes('Skin check'));
  assert(allTags([]).includes('Imaging'));
  equal(t.log.filter((e) => e.action.startsWith('tag')).length, 3);
});

test('extras: snooze counts working days and keeps the time', () => {
  const t = task({ top: { dueAt: at(18, 15).toISOString() } }); // Friday 18th 15:00
  const d = snoozeDate(t, '1d', at(15));
  equal([d.getDate(), d.getHours()], [21, 15]); // Monday
  const overdue = task({ top: { dueAt: at(11, 9).toISOString() } }); // overdue, from now
  const d2 = snoozeDate(overdue, '2d', at(15, 12)); // Tue 15th + 2 = Thu 17th 09:00
  equal([d2.getDate(), d2.getHours()], [17, 9]);
  const d3 = snoozeDate(t, '1w', at(15)); // Fri 18th + 5 working days = Fri 25th
  equal(d3.getDate(), 25);
  t.alerted = { due: 'x' };
  snoozeTask(t, '1d', at(15));
  equal(t.alerted.due, null);
  equal(t.log.at(-1).action, 'snoozed');
});

test('extras: day summary and its wording', () => {
  const now = at(15, 8);
  const s = defaultState();
  s.tasks.push(task({ top: { dueAt: at(14, 17).toISOString() } }));
  s.tasks.push(task({ top: { dueAt: at(15, 17).toISOString(), callBackAt: at(15, 11).toISOString() } }));
  const sum = daySummary(s, now);
  equal([sum.overdue, sum.dueToday, sum.callBacks, sum.open], [1, 1, 1, 2]);
  equal(summaryText(sum), '1 overdue, 1 due today, 1 call-back today.');
});

test('extras: no-answer suggestion after 3 calls', () => {
  const t = task();
  recordNoAnswer(t, at(10, 9));
  recordNoAnswer(t, at(10, 10));
  equal(noAnswerSuggestion(t), null);
  recordNoAnswer(t, at(10, 11));
  assert(/Called 3 times/.test(noAnswerSuggestion(t)));
});

test('extras: undo restores a changed or deleted task', () => {
  const s = defaultState();
  const t = task({ patient: { name: 'Test Patient' } });
  s.tasks.push(t);
  pushUndo(s, 'Done', t, at(10));
  completeTask(t, at(10, 11));
  applyUndo(s, at(10, 12));
  equal(s.tasks[0].completedAt, null);
  equal(s.tasks[0].log.at(-1).action, 'undo');
  pushUndo(s, 'Delete', s.tasks[0], at(10));
  s.tasks = [];
  applyUndo(s, at(10));
  equal(s.tasks.length, 1);
  equal(applyUndo(s, at(10)), null);
  for (let i = 0; i < 30; i++) pushUndo(s, 'x', s.tasks[0]);
  equal(s.undo.length, 20);
});

test('extras: activity log is newest first and searchable', () => {
  const a = task({ patient: { name: 'Alpha Test' } }, at(10, 9));
  const b = task({ patient: { name: 'Beta Test' } }, at(10, 10));
  recordNoAnswer(a, at(10, 11));
  const rows = activityLog([a, b]);
  equal(rows[0].action, 'no answer');
  equal(rows[0].title, 'Alpha Test');
  equal(activityLog([a, b], { query: 'beta' }).length, 1);
});

test('extras: migrate fills new settings and templates', () => {
  const old = defaultState();
  delete old.templates;
  delete old.settings.drive;
  const { state } = migrate(old);
  equal(state.settings.drive.keep, 14);
  equal(state.settings.drive.enabled, false);
  equal(state.templates.length, 4);
});

test('extras: a recent Drive backup stops the weekly reminder', () => {
  const s = defaultState();
  s.tasks.push(task());
  assert(backupDue(s, at(15)));
  s.settings.drive.enabled = true;
  s.settings.drive.lastBackupAt = at(14).toISOString();
  assert(!backupDue(s, at(15)));
});

test('templates: first names', () => {
  equal(firstNameOf('TESTER, Jane Ann'), 'Jane');
  equal(firstNameOf('jane tester'), 'Jane');
  equal(firstNameOf('McKay-Test'), 'McKay-Test');
  equal(firstNameOf(''), '');
  equal(displayName('TESTER, JANE'), 'Jane Tester');
});

test('templates: fill and mailto', () => {
  const t = task({ patient: { name: 'TESTER, Jane', email: 'jane@example.com', urn: 'TST1' } });
  const tpl = defaultTemplates()[0];
  const out = fillTemplate(tpl, t, { emailSignature: 'Dr Test\nExample Clinic' });
  equal(out.to, 'jane@example.com');
  assert(out.body.startsWith('Dear Jane,'));
  assert(out.body.endsWith('Kind regards,\nDr Test\nExample Clinic'));
  equal(fillTemplate({ subject: 'Hi {firstName} {other}', body: '' }, task(), {}).subject, 'Hi patient {other}');
  const url = mailtoUrl({ to: 'jane@example.com', subject: 'A & B', body: 'Line 1\nLine 2' });
  equal(url, 'mailto:jane@example.com?subject=A%20%26%20B&body=Line%201%0D%0ALine%202');
});

test('records request: filled from the task and the settings', async () => {
  const { fillRecordsRequest } = await import('../js/templates.js');
  const { recordRecordsRequest } = await import('../js/model.js');
  const t = task({ patient: { name: 'TESTER, Jane Ann', urn: 'TST123456', email: 'jane@example.com' } });
  const s = { ...defaultSettings(), recordsEmail: 'records@example.com', emailSignature: 'Dr Test' };
  const m = fillRecordsRequest(t, s);
  equal(m.to, 'records@example.com');
  equal(m.subject, 'Please email test results: TESTER, Jane Ann, URN TST123456');
  assert(m.body.includes('Patient name: TESTER, Jane Ann\nURN: TST123456'));
  assert(m.body.endsWith('Kind regards,\nDr Test'));
  recordRecordsRequest(t, at(10, 9, 30));
  assert(t.notesHtml.includes('Results request sent to medical records.'));
  equal(t.log.at(-1).action, 'results request sent to medical records');
});
