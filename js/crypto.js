// Encryption. Web Crypto only, nothing leaves the PC.
//
// A random data key (DK) encrypts the state with AES-256-GCM.
// The DK is stored twice: wrapped by a key derived from the password, and wrapped by a key derived
// from the recovery code (both PBKDF2-SHA256, 600,000 iterations, random 16-byte salt).
// Either one can unlock. Changing the password only re-wraps the DK.

export const ITERATIONS = 600000;
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0 or 1
const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();

export class WrongSecretError extends Error {
  constructor(message = 'That password or code is not right.') {
    super(message);
    this.name = 'WrongSecretError';
  }
}

export function toB64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < arr.length; i += 0x8000) s += String.fromCharCode(...arr.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromB64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function randomBytes(n) {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

/** A recovery code like "ABCD-EFGH-JKLM-NPQR-STUV-WXYZ" (24 characters, 120 bits). */
export function generateRecoveryCode() {
  const bytes = randomBytes(24);
  let code = '';
  for (let i = 0; i < 24; i++) {
    code += RECOVERY_ALPHABET[bytes[i] & 31];
    if (i % 4 === 3 && i < 23) code += '-';
  }
  return code;
}

/** Ignore case, spaces and dashes when the recovery code is typed back in. */
export function normaliseRecoveryCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

async function deriveWrappingKey(secret, salt, iterations) {
  const base = await subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey']
  );
}

async function wrapWith(dk, secret, iterations) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const wk = await deriveWrappingKey(secret, salt, iterations);
  const wrapped = await subtle.wrapKey('raw', dk, wk, { name: 'AES-GCM', iv });
  return { salt: toB64(salt), iv: toB64(iv), key: toB64(wrapped) };
}

async function unwrapWith(slot, secret, iterations) {
  const wk = await deriveWrappingKey(secret, fromB64(slot.salt), iterations);
  try {
    return await subtle.unwrapKey(
      'raw',
      fromB64(slot.key),
      wk,
      { name: 'AES-GCM', iv: fromB64(slot.iv) },
      { name: 'AES-GCM', length: 256 },
      true, // extractable, so it can be re-wrapped when the password changes
      ['encrypt', 'decrypt']
    );
  } catch {
    throw new WrongSecretError();
  }
}

/**
 * Make a new vault header. Returns { header, dk, recoveryCode }.
 * The recovery code is shown once and never stored.
 */
export async function createKeys(password, { iterations = ITERATIONS } = {}) {
  const dk = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const recoveryCode = generateRecoveryCode();
  const header = {
    v: 1,
    iter: iterations,
    pw: await wrapWith(dk, password, iterations),
    rc: await wrapWith(dk, normaliseRecoveryCode(recoveryCode), iterations),
  };
  return { header, dk, recoveryCode };
}

export function unlockWithPassword(header, password) {
  return unwrapWith(header.pw, password, header.iter || ITERATIONS);
}

export function unlockWithRecoveryCode(header, code) {
  return unwrapWith(header.rc, normaliseRecoveryCode(code), header.iter || ITERATIONS);
}

/** New header with the password slot re-wrapped. The data itself is not re-encrypted. */
export async function changePassword(header, dk, newPassword) {
  return { ...header, pw: await wrapWith(dk, newPassword, header.iter || ITERATIONS) };
}

/** Encrypt any JSON-able value. A fresh 12-byte IV every time. */
export async function encryptJSON(dk, value) {
  const iv = randomBytes(12);
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, dk, enc.encode(JSON.stringify(value)));
  return { iv: toB64(iv), ciphertext: toB64(ct) };
}

export async function decryptJSON(dk, box) {
  try {
    const pt = await subtle.decrypt({ name: 'AES-GCM', iv: fromB64(box.iv) }, dk, fromB64(box.ciphertext));
    return JSON.parse(dec.decode(pt));
  } catch {
    throw new WrongSecretError('The data could not be decrypted with this key.');
  }
}

/** Rough strength hint for the password box. */
export function passwordHint(pw) {
  const p = String(pw || '');
  if (p.length < 8) return { ok: false, text: 'At least 8 characters, please.' };
  let score = 0;
  if (p.length >= 12) score++;
  if (p.length >= 16) score++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) score++;
  if (/\d/.test(p)) score++;
  if (/[^A-Za-z0-9]/.test(p)) score++;
  if (score <= 1) return { ok: true, text: 'Weak. A longer phrase of a few words is stronger.' };
  if (score <= 3) return { ok: true, text: 'Fair.' };
  return { ok: true, text: 'Strong.' };
}
