import { test, equal, assert } from './harness.js';

const browserOnly = { browserOnly: true };

test('editor: sanitizer keeps colours, bold and line structure', async () => {
  const { sanitizeHtml } = await import('../js/editor.js');
  const out = sanitizeHtml('<div><span style="color: rgb(198, 40, 40); font-size: 40px">Hb 98</span> <b>low</b></div>');
  assert(out.includes('color: rgb(198, 40, 40)'), out);
  assert(!out.includes('font-size'), out);
  assert(out.includes('<b>low</b>'), out);
}, browserOnly);

test('editor: sanitizer removes scripts, links, images and handlers', async () => {
  const { sanitizeHtml } = await import('../js/editor.js');
  const out = sanitizeHtml('<p onclick="x()">Hi<script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:x">link</a></p>');
  equal(out, '<p>Hilink</p>');
}, browserOnly);

test('editor: sanitizer rejects unsafe colour values', async () => {
  const { sanitizeHtml } = await import('../js/editor.js');
  const out = sanitizeHtml('<span style="background-image:url(http://x)">x</span>');
  equal(out, '<span>x</span>');
}, browserOnly);
