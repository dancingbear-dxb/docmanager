import { test, equal, assert } from './harness.js';
import { parsePatientText } from '../js/parse-patient.js';
import { parseResultLine, reformatResults, rangeStatus } from '../js/reformat.js';

// Made-up test text only.
test('patient paste: labelled fields on one line', () => {
  const p = parsePatientText('Patient Name: TESTER, Jane Ann   URN: TST123456   DOB: 01/02/1980\nMobile: +971 50 123 4567\nEmail: jane.tester@example.com');
  equal(p, { name: 'TESTER, Jane Ann', urn: 'TST123456', phone: '050 123 4567', email: 'jane.tester@example.com' });
});

test('patient paste: other labels, titles and separators', () => {
  equal(parsePatientText('Name - Mr John Sample\nMRN: 00012345\nTel: 04 123 4567').name, 'John Sample');
  equal(parsePatientText('Patient: Mary Example | File No: 55667 | Phone: +44 7700 900123'),
    { name: 'Mary Example', urn: '55667', phone: '+44 7700 900123', email: '' });
});

test('patient paste: unlabelled SURNAME, Given and a bare UAE mobile', () => {
  const p = parsePatientText('SAMPLE, John\nUR No: AB-778899\n0559876543');
  equal(p, { name: 'SAMPLE, John', urn: 'AB-778899', phone: '055 987 6543', email: '' });
});

test('patient paste: nothing found leaves blanks', () => {
  equal(parsePatientText('just some words'), { name: '', urn: '', phone: '', email: '' });
});

test('reformat: range checks', () => {
  equal(rangeStatus('98', '', '130-180'), 'low');
  equal(rangeStatus('190', '', '130 - 180'), 'high');
  equal(rangeStatus('7.8', '', '<5.7'), 'high');
  equal(rangeStatus('45', '', '>60'), 'low');
  equal(rangeStatus('90', '>', '>60'), null);
  equal(rangeStatus('1', '<', '<5'), null);
  equal(rangeStatus('150', '', '130-180'), null);
});

test('reformat: common lab line layouts', () => {
  equal(parseResultLine('Haemoglobin 98 g/L (130-180) L'), { name: 'Haemoglobin', cmp: '', value: '98', units: 'g/L', range: '130-180', status: 'low' });
  equal(parseResultLine('Potassium\t5.9\tmmol/L\t3.5 - 5.2\tH').status, 'high');
  equal(parseResultLine('Sodium 141 mmol/L 135-145').status, null);
  equal(parseResultLine('WCC 11.2 x10^9/L (4.0-11.0)').units, 'x10^9/L');
  equal(parseResultLine('HbA1c 7.8 % (<5.7) H').status, 'high');
  equal(parseResultLine('Ferritin 8 ug/L (30-400) *').status, 'low');
  equal(parseResultLine('Comment: haemolysed sample'), null);
  equal(parseResultLine('FULL BLOOD COUNT'), null);
});

test('reformat: block keeps unrecognised lines and colours abnormal ones', () => {
  const r = reformatResults('FULL BLOOD COUNT\nHb 98 g/L (130-180)\nPlatelets 250 x10^9/L 150-400\n\nComment: <see note>\nTSH 0.02 mIU/L 0.4-4.0\nGlucose 9.1 mmol/L 3.9-7.8');
  equal([r.recognised, r.unrecognised, r.abnormal], [4, 2, 3]);
  assert(r.html.includes('FULL BLOOD COUNT'));
  assert(r.html.includes('&lt;see note&gt;'), 'unrecognised text is escaped');
  assert(r.html.includes('color: #1565c0; font-weight: bold;">Hb: 98 g/L (130-180) LOW'));
  assert(r.html.includes('color: #c62828; font-weight: bold;">Glucose: 9.1 mmol/L (3.9-7.8) HIGH'));
  assert(r.text.includes('Platelets: 250 x10^9/L (150-400)\n\nComment: <see note>'));
});
