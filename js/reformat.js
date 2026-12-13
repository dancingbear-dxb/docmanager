// Results reformatter: turns pasted lab lines into "Test: value units (range) HIGH/LOW", colouring abnormal ones.
// Fixed rules, no AI. A line the rules don't recognise is kept exactly as pasted, never guessed.
// The rules are general for now and get tuned to the real layouts once de-identified samples arrive.

import { escapeHtml } from './model.js';

export const COLOURS = { high: '#c62828', low: '#1565c0' };

const NUM = '-?\\d+(?:\\.\\d+)?';
const RANGE = `(?:[<>]=?\\s*${NUM}|${NUM}\\s*(?:-|–|—|to)\\s*${NUM})`;
const FLAG = '(?:\\*?(?:HH|LL|H|L|High|Low|Abnormal|Abn|A)\\*?|\\*)';
const UNITS = '(?:[xX×]\\s?10\\s?[\\^*]?\\s?\\d+\\s?\\/\\s?[A-Za-z]+|[A-Za-zµμ%][\\w%µμ/.^*]*(?:\\/[\\w.^]+)*)';

// name, optional ":" or "=", value (with < or >), then in any order: flag, units, range, flag
const LINE_RE = new RegExp(
  `^\\s*(?<name>[A-Za-z0-9][A-Za-z0-9 ()/.,'%+\\-]*?)\\s*[:=]?\\s+(?<cmp>[<>]=?)?\\s*(?<value>${NUM})` +
  `(?:\\s*(?<flagA>${FLAG})(?=\\s|$))?` +
  `(?:\\s+(?<units>${UNITS}))?` +
  `(?:\\s*[([]?\\s*(?<range>${RANGE})\\s*[)\\]]?)?` +
  `(?:\\s*(?<flagB>${FLAG}))?\\s*$`
);

const FLAG_WORDS = /^(\*?(HH|LL|H|L|High|Low|Abnormal|Abn|A)\*?|\*)$/i;

function flagKind(flag) {
  const f = String(flag || '').replace(/\*/g, '').toLowerCase();
  if (!f && flag === '*') return 'abnormal';
  if (['h', 'hh', 'high'].includes(f)) return 'high';
  if (['l', 'll', 'low'].includes(f)) return 'low';
  if (['a', 'abn', 'abnormal'].includes(f) || flag === '*') return 'abnormal';
  return null;
}

/** Compare a value to a range like "130-180", "<5.7" or ">60". Returns 'high', 'low' or null. */
export function rangeStatus(value, cmp, range) {
  if (!range) return null;
  const v = Number(value);
  const r = range.replace(/\s+/g, '');
  let m = /^([<>]=?)(-?\d+(?:\.\d+)?)$/.exec(r);
  if (m) {
    const limit = Number(m[2]);
    if (m[1].startsWith('<')) {
      if (cmp && cmp.startsWith('<')) return null;
      return v > limit || (m[1] === '<' && v === limit) ? 'high' : null;
    }
    if (cmp && cmp.startsWith('>')) return null;
    return v < limit || (m[1] === '>' && v === limit) ? 'low' : null;
  }
  m = /^(-?\d+(?:\.\d+)?)(?:-|–|—|to)(-?\d+(?:\.\d+)?)$/.exec(r);
  if (!m) return null;
  const lo = Number(m[1]);
  const hi = Number(m[2]);
  if (cmp && cmp.startsWith('<')) return v <= lo ? 'low' : null;
  if (cmp && cmp.startsWith('>')) return v >= hi ? 'high' : null;
  if (v < lo) return 'low';
  if (v > hi) return 'high';
  return null;
}

/** Parse one line. Returns a result object or null if the line isn't recognised. */
export function parseResultLine(line) {
  const m = LINE_RE.exec(line);
  if (!m) return null;
  const g = m.groups;
  if (!/[A-Za-z]/.test(g.name)) return null;
  let units = g.units || '';
  let flag = g.flagB || g.flagA || '';
  if (units && FLAG_WORDS.test(units) && !flag) { flag = units; units = ''; }
  if (units && FLAG_WORDS.test(units)) units = '';
  const fromFlag = flagKind(flag);
  const fromRange = rangeStatus(g.value, g.cmp, g.range);
  const status = fromFlag === 'high' || fromFlag === 'low' ? fromFlag : fromRange || fromFlag;
  return {
    name: g.name.trim().replace(/\s+/g, ' '),
    cmp: g.cmp || '',
    value: g.value,
    units,
    range: g.range ? g.range.replace(/\s*(-|–|—|to)\s*/, '-').replace(/\s+/g, '') : '',
    status, // 'high' | 'low' | 'abnormal' | null
  };
}

const STATUS_TEXT = { high: 'HIGH', low: 'LOW', abnormal: 'ABNORMAL' };

export function resultText(r) {
  let s = `${r.name}: ${r.cmp}${r.value}${r.units ? ' ' + r.units : ''}`;
  if (r.range) s += ` (${r.range})`;
  if (r.status) s += ` ${STATUS_TEXT[r.status]}`;
  return s;
}

/**
 * Reformat a pasted block. Returns { html, text, recognised, unrecognised, abnormal }.
 * html is safe to put in the notes; unrecognised lines are escaped and kept as pasted.
 */
export function reformatResults(raw) {
  const lines = String(raw || '').replace(/\r/g, '').split('\n');
  const html = [];
  const text = [];
  let recognised = 0;
  let unrecognised = 0;
  let abnormal = 0;
  for (const line of lines) {
    if (!line.trim()) { html.push('<div><br></div>'); text.push(''); continue; }
    const r = parseResultLine(line);
    if (!r) {
      unrecognised++;
      html.push(`<div>${escapeHtml(line)}</div>`);
      text.push(line);
      continue;
    }
    recognised++;
    const t = resultText(r);
    text.push(t);
    if (r.status) {
      abnormal++;
      const colour = r.status === 'low' ? COLOURS.low : COLOURS.high;
      html.push(`<div><span style="color: ${colour}; font-weight: bold;">${escapeHtml(t)}</span></div>`);
    } else {
      html.push(`<div>${escapeHtml(t)}</div>`);
    }
  }
  while (html.length && html[html.length - 1] === '<div><br></div>') { html.pop(); text.pop(); }
  return { html: html.join(''), text: text.join('\n'), recognised, unrecognised, abnormal };
}
