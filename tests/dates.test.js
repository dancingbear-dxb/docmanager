import { test, equal } from './harness.js';
import { defaultDue, formatStamp, formatDue, toLocalInput, fromLocalInput, addWorkingDays, tomorrowAt } from '../js/dates.js';

// December 2026: Thu 10, Fri 11, Sat 12, Sun 13, Mon 14, Tue 15, Wed 16.
const d = (day, h = 10, m = 0) => new Date(2026, 11, day, h, m);

test('dates: Thursday -> Monday 17:00', () => equal(toLocalInput(defaultDue(d(10))), '2026-12-14T17:00'));
test('dates: Friday -> Tuesday 17:00', () => equal(toLocalInput(defaultDue(d(11))), '2026-12-15T17:00'));
test('dates: Saturday -> Tuesday 17:00', () => equal(toLocalInput(defaultDue(d(12))), '2026-12-15T17:00'));
test('dates: Sunday -> Tuesday 17:00', () => equal(toLocalInput(defaultDue(d(13))), '2026-12-15T17:00'));
test('dates: Monday -> Wednesday 17:00', () => equal(toLocalInput(defaultDue(d(14, 23, 59))), '2026-12-16T17:00'));
test('dates: crosses month and year end', () => equal(toLocalInput(defaultDue(new Date(2026, 11, 31, 9))), '2027-01-04T17:00'));
test('dates: custom time and day count', () => equal(toLocalInput(defaultDue(d(10), { days: 1, time: '09:30' })), '2026-12-11T09:30'));
test('dates: addWorkingDays skips weekend', () => equal(addWorkingDays(d(11), 1).getDate(), 14));
test('dates: stamp format', () => equal(formatStamp(d(13, 11, 42)), '13 Dec 2026 11:42'));
test('dates: formatDue today/tomorrow/other', () => {
  const now = d(14, 9);
  equal(formatDue(d(14, 17), now), 'Today 17:00');
  equal(formatDue(d(15, 9), now), 'Tomorrow 09:00');
  equal(formatDue(d(13, 17), now), 'Yesterday 17:00');
  equal(formatDue(d(16, 17), now), 'Wed 16 Dec 17:00');
  equal(formatDue(new Date(2027, 0, 4, 17), now), 'Mon 4 Jan 2027 17:00');
});
test('dates: datetime-local round trip', () => {
  const x = d(15, 14, 30);
  equal(fromLocalInput(toLocalInput(x)).getTime(), x.getTime());
  equal(fromLocalInput(''), null);
});
test('dates: tomorrow 9 AM', () => equal(toLocalInput(tomorrowAt(d(11, 22), '09:00')), '2026-12-12T09:00'));
