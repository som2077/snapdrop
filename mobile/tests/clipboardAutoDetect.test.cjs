const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/utils/clipboardAutoDetect.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const moduleUnderTest = { exports: {} };
new Function('module', 'exports', outputText)(moduleUnderTest, moduleUnderTest.exports);
const { evaluateClipboardLink, CLIPBOARD_LINK_TTL_MS } = moduleUnderTest.exports;

test('a copied link opens only once across repeated checks and after two minutes', () => {
  const url = 'https://youtube.com/watch?v=abc';
  const first = evaluateClipboardLink(null, url, 1000, false, false);
  assert.equal(first.shouldOpen, true);
  assert.equal(evaluateClipboardLink(first.record, url, 61000, false, false).shouldOpen, false);
  assert.equal(evaluateClipboardLink(first.record, url, 1000 + CLIPBOARD_LINK_TTL_MS + 1, false, false).shouldOpen, false);
});

test('a link observed while busy expires after two minutes', () => {
  const url = 'https://youtube.com/watch?v=abc';
  const pending = evaluateClipboardLink(null, url, 1000, false, true);
  assert.equal(pending.shouldOpen, false);
  assert.equal(evaluateClipboardLink(pending.record, url, 1000 + CLIPBOARD_LINK_TTL_MS, false, false).shouldOpen, true);
  assert.equal(evaluateClipboardLink(pending.record, url, 1000 + CLIPBOARD_LINK_TTL_MS + 1, false, false).shouldOpen, false);
});

test('an Android clipboard timestamp rejects a link copied over two minutes ago', () => {
  const url = 'https://youtube.com/watch?v=abc';
  const now = 500000;
  const stale = evaluateClipboardLink(null, url, now, false, false, now - CLIPBOARD_LINK_TTL_MS - 1);
  assert.equal(stale.shouldOpen, false);
  assert.equal(stale.record.handled, true);

  const fresh = evaluateClipboardLink(null, url, now, false, false, now - 30000);
  assert.equal(fresh.shouldOpen, true);
});

test('a new copy event or different URL can open again, clearing clipboard resets state', () => {
  const url = 'https://youtube.com/watch?v=abc';
  const first = evaluateClipboardLink(null, url, 1000, false, false);
  assert.equal(evaluateClipboardLink(first.record, url, 1500, true, false).shouldOpen, false);
  assert.equal(evaluateClipboardLink(first.record, url, 4000, true, false).shouldOpen, true);
  assert.equal(evaluateClipboardLink(first.record, 'https://youtu.be/xyz', 5000, false, false).shouldOpen, true);
  assert.deepEqual(evaluateClipboardLink(first.record, null, 6000, false, false), { record: null, shouldOpen: false });
});
