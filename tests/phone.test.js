import { test, equal } from './harness.js';
import { formatPhone, isUaeMobile } from '../js/phone.js';

const cases = [
  ['0501234567', '050 123 4567'],
  ['+971501234567', '050 123 4567'],
  ['00971 50 123 4567', '050 123 4567'],
  ['971501234567', '050 123 4567'],
  ['+971 (0)55 987 6543', '055 987 6543'],
  ['+971-52-111-2222', '052 111 2222'],
  ['058 123 4567', '058 123 4567'],
];
for (const [input, out] of cases) test(`phone: ${input} -> ${out}`, () => equal(formatPhone(input), out));

const untouched = ['04 123 4567', '+97141234567', '+44 7700 900123', '+61 412 345 678', '501234567', 'ext 204', ''];
for (const input of untouched) test(`phone: "${input}" left as entered`, () => equal(formatPhone(input), input));

test('phone: trims whitespace on untouched numbers', () => equal(formatPhone('  +44 7700 900123 '), '+44 7700 900123'));
test('phone: isUaeMobile', () => {
  equal(isUaeMobile('+971501234567'), true);
  equal(isUaeMobile('+44 7700 900123'), false);
});
