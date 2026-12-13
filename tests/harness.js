// A tiny test runner that works in the browser (tests/index.html) and in Node (tests/run-node.mjs).

const tests = [];

export function test(name, fn, { browserOnly = false } = {}) {
  tests.push({ name, fn, browserOnly });
}

export function assert(cond, message = 'assertion failed') {
  if (!cond) throw new Error(message);
}

export function equal(actual, expected, message = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${message ? message + ': ' : ''}expected ${e}, got ${a}`);
}

export async function rejects(fn, errorName, message = '') {
  try {
    await fn();
  } catch (err) {
    if (errorName && err.name !== errorName) throw new Error(`${message} expected ${errorName}, got ${err.name}`);
    return;
  }
  throw new Error(`${message} expected an error`);
}

export async function runAll(report = () => {}) {
  const inBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
  const results = [];
  for (const t of tests) {
    if (t.browserOnly && !inBrowser) {
      results.push({ name: t.name, status: 'skipped' });
      report(results.at(-1));
      continue;
    }
    try {
      await t.fn();
      results.push({ name: t.name, status: 'passed' });
    } catch (err) {
      results.push({ name: t.name, status: 'failed', error: err.message });
    }
    report(results.at(-1));
  }
  return results;
}
