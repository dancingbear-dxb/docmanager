import { test, equal, assert } from './harness.js';
import { backupFileName, isValidClientId, pickDeletions, shouldRunToday, buildMultipartBody, q, friendlyError } from '../js/drive.js';
import { buildBackupFile, parseBackupText } from '../js/backup.js';

test('drive: file names and client ID check', () => {
  equal(backupFileName(new Date(2026, 11, 3, 9, 5)), 'docmanager-backup-2026-12-03-0905.dmbak');
  assert(isValidClientId('1234567890-abc123def456.apps.googleusercontent.com'));
  assert(!isValidClientId('my client'));
  assert(!isValidClientId(''));
});

test('drive: keep the newest 14', () => {
  const files = Array.from({ length: 17 }, (_, i) => ({ id: `f${i}`, createdTime: new Date(2026, 11, i + 1).toISOString() }));
  const del = pickDeletions(files.reverse().slice().sort(() => 0.5 - Math.random()), 14);
  equal(del.map((f) => f.id).sort(), ['f0', 'f1', 'f2']);
  equal(pickDeletions(files.slice(0, 3), 14), []);
  equal(pickDeletions(files.slice(0, 3), 0).length, 2, 'always keeps at least one');
});

test('drive: once per day, only when set up', () => {
  const d = { enabled: true, clientId: '1-a.apps.googleusercontent.com', lastBackupAt: null };
  assert(shouldRunToday(d, new Date(2026, 11, 14, 9)));
  d.lastBackupAt = new Date(2026, 11, 14, 8).toISOString();
  assert(!shouldRunToday(d, new Date(2026, 11, 14, 18)));
  assert(shouldRunToday(d, new Date(2026, 11, 15, 8)));
  assert(!shouldRunToday({ ...d, enabled: false }, new Date(2026, 11, 15, 8)));
  assert(!shouldRunToday({ ...d, clientId: '' }, new Date(2026, 11, 15, 8)));
});

test('drive: multipart body and query escaping', () => {
  const body = buildMultipartBody({ name: 'x.dmbak' }, '{"a":1}', 'BOUND');
  equal(body, '--BOUND\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"name":"x.dmbak"}\r\n--BOUND\r\nContent-Type: application/octet-stream\r\n\r\n{"a":1}\r\n--BOUND--\r\n');
  equal(q("it's"), "it\\'s");
  assert(/closed or blocked/.test(friendlyError(new Error('popup_closed'))));
});

test('backup: only an encrypted record can be wrapped', () => {
  const record = { v: 1, header: { v: 1 }, iv: 'aaaa', ciphertext: 'bbbb', savedAt: 'x' };
  const file = buildBackupFile(record, new Date(2026, 11, 14));
  equal(file.format, 'docmanager-backup');
  equal(parseBackupText(JSON.stringify(file)).record, record);
  let threw = false;
  try { buildBackupFile({ tasks: [], header: {}, iv: 'a', ciphertext: 'b' }); } catch { threw = true; }
  assert(threw, 'readable data refused');
  threw = false;
  try { buildBackupFile({ header: {}, iv: 'a' }); } catch { threw = true; }
  assert(threw, 'missing ciphertext refused');
  threw = false;
  try { parseBackupText('{"format":"other"}'); } catch { threw = true; }
  assert(threw);
});
