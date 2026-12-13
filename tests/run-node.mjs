// Optional: run the tests with Node (node tests/run-node.mjs). The browser page tests/index.html runs the same tests.
import { runAll } from './all.js';

const results = await runAll((r) => {
  const mark = r.status === 'passed' ? 'ok  ' : r.status === 'skipped' ? 'skip' : 'FAIL';
  console.log(`${mark} ${r.name}${r.error ? '  -> ' + r.error : ''}`);
});
const failed = results.filter((r) => r.status === 'failed').length;
const skipped = results.filter((r) => r.status === 'skipped').length;
console.log(`\n${results.length - failed - skipped} passed, ${failed} failed, ${skipped} skipped (browser only)`);
process.exit(failed ? 1 : 0);
