// Email templates. Placeholders: {firstName} {name} {urn} {signature}.
// The default wording is a starting point; every template can be edited in Settings > Email templates.

export function defaultTemplates() {
  return [
    {
      id: 'normal',
      name: 'Results are normal',
      subject: 'Your recent test results',
      body: 'Dear {firstName},\n\nYour recent test results have come back and they are normal. No further action is needed at this stage.\n\nIf you have any questions, please contact the clinic.\n\nKind regards,\n{signature}',
    },
    {
      id: 'review',
      name: 'Please book a review',
      subject: 'Your recent test results: please book a review',
      body: 'Dear {firstName},\n\nYour recent test results have come back. I would like to go through them with you, so please book a review appointment with me at your earliest opportunity.\n\nKind regards,\n{signature}',
    },
    {
      id: 'call',
      name: 'Please call the clinic',
      subject: 'Please call the clinic about your results',
      body: 'Dear {firstName},\n\nI have tried to reach you by phone about your recent test results. Please call the clinic so we can discuss them.\n\nKind regards,\n{signature}',
    },
    {
      id: 'repeat',
      name: 'Repeat test needed',
      subject: 'A repeat test is needed',
      body: 'Dear {firstName},\n\nYour recent test results show that a repeat test is needed. Please contact the clinic to arrange it.\n\nKind regards,\n{signature}',
    },
  ];
}

const titleCase = (s) => s.toLowerCase().replace(/(^|[\s'-])([a-z])/g, (m, p, c) => p + c.toUpperCase());

/** "SMITH, Jane Ann" -> "Jane"; "jane smith" -> "Jane"; "" -> "" */
export function firstNameOf(fullName) {
  const raw = String(fullName || '').trim();
  if (!raw) return '';
  const given = raw.includes(',') ? raw.split(',')[1].trim() : raw;
  const first = given.split(/\s+/)[0] || '';
  return first === first.toUpperCase() || first === first.toLowerCase() ? titleCase(first) : first;
}

export function displayName(fullName) {
  const raw = String(fullName || '').trim();
  if (!raw) return '';
  const name = raw.includes(',') ? `${raw.split(',')[1].trim()} ${raw.split(',')[0].trim()}` : raw;
  return name === name.toUpperCase() ? titleCase(name) : name;
}

/** Fill a template for a task. Unknown placeholders are left as they are. */
export function fillTemplate(tpl, task, settings = {}) {
  const values = {
    firstName: firstNameOf(task.patient?.name) || 'patient',
    name: displayName(task.patient?.name),
    urn: (task.patient?.urn || '').trim(),
    signature: (settings.emailSignature || '').trim(),
  };
  const fill = (text) => String(text || '').replace(/\{(\w+)\}/g, (m, key) => (key in values ? values[key] : m)).replace(/\n{3,}$/, '\n');
  return {
    to: (task.patient?.email || '').trim(),
    subject: fill(tpl.subject),
    body: fill(tpl.body).replace(/\s+$/, ''),
  };
}

export function mailtoUrl({ to, subject, body }) {
  const q = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\r?\n/g, '\r\n'))}`;
  return `mailto:${encodeURIComponent(to).replace(/%40/g, '@')}?${q}`;
}

export function newTemplateId() {
  return 'tpl' + Math.random().toString(36).slice(2, 9);
}
