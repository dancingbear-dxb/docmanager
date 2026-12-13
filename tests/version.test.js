import { test, equal } from './harness.js';
import { VERSION } from '../js/version.js';

async function readText(rel) {
  if (typeof window !== 'undefined') return (await fetch(rel, { cache: 'no-store' })).text();
  const { readFile } = await import('node:fs/promises');
  return readFile(new URL(rel, import.meta.url), 'utf8');
}

test('version: sw.js and js/version.js match', async () => {
  const sw = await readText('../sw.js');
  const m = /const VERSION = '([^']+)'/.exec(sw);
  equal(m && m[1], VERSION);
});

test('version: every app file is in the offline cache list', async () => {
  const sw = await readText('../sw.js');
  for (const f of ['./index.html', './manifest.webmanifest', './js/app.js', './js/crypto.js', './css/base.css']) {
    equal(sw.includes(`'${f}'`), true, f);
  }
});
