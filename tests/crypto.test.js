import { test, equal, assert, rejects } from './harness.js';
import {
  createKeys, unlockWithPassword, unlockWithRecoveryCode, changePassword, encryptJSON, decryptJSON,
  generateRecoveryCode, normaliseRecoveryCode, passwordHint, ITERATIONS,
} from '../js/crypto.js';

// Fewer iterations keep the tests quick; one test checks the real setting.
const FAST = { iterations: 1000 };
const sample = { tasks: [{ title: 'Test task', patient: { name: 'Test Patient', urn: 'TEST-0001' } }] };

test('crypto: uses 600,000 PBKDF2 iterations by default', () => equal(ITERATIONS, 600000));

test('crypto: encrypt/decrypt round trip', async () => {
  const { dk } = await createKeys('correct horse', FAST);
  const box = await encryptJSON(dk, sample);
  assert(!box.ciphertext.includes('Test Patient'), 'ciphertext must not contain plain text');
  equal(await decryptJSON(dk, box), sample);
});

test('crypto: fresh IV each save', async () => {
  const { dk } = await createKeys('correct horse', FAST);
  const a = await encryptJSON(dk, sample);
  const b = await encryptJSON(dk, sample);
  assert(a.iv !== b.iv && a.ciphertext !== b.ciphertext, 'IV must change');
});

test('crypto: password unlocks', async () => {
  const { header, dk } = await createKeys('correct horse', FAST);
  const box = await encryptJSON(dk, sample);
  const dk2 = await unlockWithPassword(header, 'correct horse');
  equal(await decryptJSON(dk2, box), sample);
});

test('crypto: wrong password fails cleanly', async () => {
  const { header } = await createKeys('correct horse', FAST);
  await rejects(() => unlockWithPassword(header, 'wrong horse'), 'WrongSecretError');
});

test('crypto: recovery code unlocks (case, spaces and dashes ignored)', async () => {
  const { header, dk, recoveryCode } = await createKeys('correct horse', FAST);
  const box = await encryptJSON(dk, sample);
  const typed = recoveryCode.toLowerCase().replace(/-/g, ' ');
  const dk2 = await unlockWithRecoveryCode(header, typed);
  equal(await decryptJSON(dk2, box), sample);
});

test('crypto: wrong recovery code fails', async () => {
  const { header } = await createKeys('correct horse', FAST);
  await rejects(() => unlockWithRecoveryCode(header, generateRecoveryCode()), 'WrongSecretError');
});

test('crypto: password change keeps data and retires old password', async () => {
  const { header, dk, recoveryCode } = await createKeys('correct horse', FAST);
  const box = await encryptJSON(dk, sample);
  const header2 = await changePassword(header, dk, 'battery staple');
  equal(await decryptJSON(await unlockWithPassword(header2, 'battery staple'), box), sample);
  await rejects(() => unlockWithPassword(header2, 'correct horse'), 'WrongSecretError');
  equal(await decryptJSON(await unlockWithRecoveryCode(header2, recoveryCode), box), sample);
});

test('crypto: recovery code format', () => {
  const code = generateRecoveryCode();
  assert(/^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){5}$/.test(code), `bad format ${code}`);
  equal(normaliseRecoveryCode(' abcd-efgh '), 'ABCDEFGH');
});

test('crypto: password hint', () => {
  equal(passwordHint('short').ok, false);
  equal(passwordHint('longenough').ok, true);
});

test('crypto: real 600k derivation completes', async () => {
  const { header } = await createKeys('correct horse');
  equal(header.iter, 600000);
  await unlockWithPassword(header, 'correct horse');
});
