// Patient paste reader: finds name, URN, phone and email in a block of text pasted from the medical software.
// Fixed rules, no AI. The label lists below are general for now; they get tuned to the real layout once a
// de-identified sample is available. Anything not found is simply left blank for typing in.

import { formatPhone } from './phone.js';

export const RULES = {
  name: ['patient full name', 'patient name', 'full name', 'name of patient', 'patient', 'name'],
  urn: ['medical record number', 'medical record no', 'ur number', 'ur no', 'u.r. no', 'urn', 'mrn no', 'mrn', 'mr no', 'mr#',
    'file number', 'file no', 'patient id', 'patient no', 'hospital no', 'pid'],
  phone: ['mobile number', 'mobile no', 'mobile', 'mob', 'cell', 'telephone', 'phone number', 'phone', 'tel', 'contact number', 'contact no'],
  email: ['email address', 'e-mail', 'email'],
  // Labels that end a value on the same line.
  stop: ['dob', 'd.o.b', 'date of birth', 'age', 'sex', 'gender', 'address', 'nationality', 'insurance', 'visit', 'doctor', 'provider',
    'emirates id', 'eid', 'id no'],
};

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\#]/g, '\\$&').replace(/\s+/g, '\\s*');
const allLabels = () => [...RULES.name, ...RULES.urn, ...RULES.phone, ...RULES.email, ...RULES.stop]
  .sort((a, b) => b.length - a.length);

function findLabelled(text, labels) {
  const others = allLabels().map(esc).join('|');
  for (const label of [...labels].sort((a, b) => b.length - a.length)) {
    const re = new RegExp(
      `(?:^|[\\s|;,(])${esc(label)}\\s*(?:[:#=]|\\s-\\s|\\t)\\s*([^\\n|;\\t]+?)\\s*(?=$|\\n|[|;\\t]|\\s{2,}|\\s(?:${others})\\s*[:#=])`,
      'im'
    );
    const m = re.exec(text);
    if (m && m[1].trim()) return m[1].trim();
  }
  return '';
}

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const UAE_MOBILE_RE = /(?:\+|00)?(?:971[\s-]?)?\(?0?\)?5\d(?:[\s-]?\d){7}/;
const SURNAME_FIRST_RE = /^\s*([A-Z][A-Z'-]+(?:\s[A-Z][A-Z'-]+)*,\s*[A-Za-z][A-Za-z' -]+?)\s*$/m;

/** Returns { name, urn, phone, email } (each '' when not found). */
export function parsePatientText(text) {
  const t = String(text || '').replace(/\r/g, '');
  let name = findLabelled(t, RULES.name);
  let urn = findLabelled(t, RULES.urn);
  let phone = findLabelled(t, RULES.phone);
  let email = findLabelled(t, RULES.email);

  if (!name) {
    const m = SURNAME_FIRST_RE.exec(t);
    if (m) name = m[1];
  }
  // Clean values
  name = name.replace(/^(mr|mrs|ms|miss|dr|master)\.?\s+/i, '').replace(/\s+/g, ' ').trim();
  urn = (urn.match(/[A-Za-z0-9][A-Za-z0-9\-/.]*/) || [''])[0];
  const emailMatch = (email && EMAIL_RE.exec(email)) || EMAIL_RE.exec(t);
  email = emailMatch ? emailMatch[0] : '';
  if (!phone) {
    const m = UAE_MOBILE_RE.exec(t.replace(EMAIL_RE, ' '));
    phone = m ? m[0] : '';
  } else {
    phone = phone.replace(/[^\d+()\s-].*$/, '').trim();
  }
  return { name, urn, phone: phone ? formatPhone(phone) : '', email };
}
