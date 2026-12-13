// Phone number display. UAE mobiles become "05x xxx xxxx"; anything else is shown exactly as entered.

/**
 * Format a phone number for display.
 * "0501234567", "+971501234567", "00971 50 123 4567", "971501234567" and "+971 (0)50 123 4567"
 * all become "050 123 4567". Landlines and international numbers are returned unchanged (trimmed).
 */
export function formatPhone(raw) {
  const original = String(raw ?? '').trim();
  if (!original) return '';
  // Only spaces, dashes, dots and brackets may be stripped; anything else means "leave it alone".
  if (/[^\d+\s\-.()]/.test(original)) return original;
  const compact = original.replace(/[\s\-.()]/g, '');
  const m = /^(?:(?:\+|00)?971)?0?(5\d{8})$/.exec(compact);
  if (!m) return original;
  // A bare 9-digit "5xxxxxxxx" with no 0 or country code is ambiguous, so leave it as entered.
  if (/^5\d{8}$/.test(compact)) return original;
  const local = '0' + m[1];
  return `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
}

/** True when the number was recognised as a UAE mobile. */
export function isUaeMobile(raw) {
  return /^05\d \d{3} \d{4}$/.test(formatPhone(raw));
}
