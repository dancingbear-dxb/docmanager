// Date helpers. All times are the PC's local time (Dubai on the work PC).

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n) => String(n).padStart(2, '0');

/** Parse "17:00" into [17, 0]. Falls back to 17:00. */
export function parseTime(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return [17, 0];
  return [Math.min(23, Number(m[1])), Math.min(59, Number(m[2]))];
}

/** True if the date falls on one of the working days (0 = Sunday ... 6 = Saturday). */
export function isWorkingDay(date, workingDays = [1, 2, 3, 4, 5]) {
  return workingDays.includes(date.getDay());
}

/** Move forward `count` working days from `from` (the start day itself never counts). */
export function addWorkingDays(from, count, workingDays = [1, 2, 3, 4, 5]) {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  if (!workingDays.length) {
    d.setDate(d.getDate() + count);
    return d;
  }
  let added = 0;
  while (added < count) {
    d.setDate(d.getDate() + 1);
    if (isWorkingDay(d, workingDays)) added++;
  }
  return d;
}

/** Default due date: `days` working days ahead at `time` (2 working days at 17:00 by default). */
export function defaultDue(now = new Date(), { days = 2, time = '17:00', workingDays = [1, 2, 3, 4, 5] } = {}) {
  const d = addWorkingDays(now, days, workingDays);
  const [h, m] = parseTime(time);
  d.setHours(h, m, 0, 0);
  return d;
}

export function atTime(base, time) {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const [h, m] = parseTime(time);
  d.setHours(h, m, 0, 0);
  return d;
}

export function todayAt(now, time = '17:00') {
  return atTime(now, time);
}

export function tomorrowAt(now, time = '17:00') {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return atTime(d, time);
}

export function addMinutes(now, minutes) {
  return new Date(now.getTime() + minutes * 60000);
}

export function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "14:30" */
export function formatTime(date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** "13 Dec 2026 11:42", used for the timestamped lines in the notes. */
export function formatStamp(date) {
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()} ${formatTime(date)}`;
}

/** "Mon 15 Dec" */
export function formatDay(date) {
  return `${DAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

/** Short due text: "Today 17:00", "Tomorrow 09:00", "Yesterday 17:00", "Mon 15 Dec 17:00", "Mon 15 Dec 2027 17:00". */
export function formatDue(date, now = new Date()) {
  if (!date) return 'No due date';
  const time = formatTime(date);
  if (sameDay(date, now)) return `Today ${time}`;
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (sameDay(date, tomorrow)) return `Tomorrow ${time}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(date, yesterday)) return `Yesterday ${time}`;
  const year = date.getFullYear() !== now.getFullYear() ? ` ${date.getFullYear()}` : '';
  return `${formatDay(date)}${year} ${time}`;
}

/** Value for <input type="datetime-local">: "2026-12-15T17:00". */
export function toLocalInput(date) {
  if (!date) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${formatTime(date)}`;
}

/** Parse a datetime-local value as local time. Returns null if empty or invalid. */
export function fromLocalInput(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(value || ''));
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
}

/** Date stamp for file names: "2026-12-13". */
export function fileDate(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function daysBetween(a, b) {
  return (b.getTime() - a.getTime()) / 86400000;
}
