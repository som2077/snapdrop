const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

// The parser has no native dependencies. Transpile only these two modules so
// the same TypeScript code can be exercised with Node's built-in test runner.
function loadModule(relativePath, dependencies = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    (name) => dependencies[name], module, module.exports,
  );
  return module.exports;
}

const { SecurityValidator } = loadModule('src/services/securityValidator.ts');
const { extractSupportedMediaUrl } = loadModule('src/utils/sharedUrl.ts', {
  '../services/securityValidator': { SecurityValidator },
});
const { imageMimeType } = loadModule('src/utils/mediaType.ts');

test('extracts a public link from a shared message and removes tracking', () => {
  assert.equal(
    extractSupportedMediaUrl('Watch this https://www.instagram.com/reel/ABC123/?igsh=tracking'),
    'https://www.instagram.com/reel/ABC123/',
  );
});

test('accepts a valid direct video link', () => {
  assert.equal(
    extractSupportedMediaUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  );
});

test('extracts the YouTube URL shared by the Android app', () => {
  assert.equal(
    extractSupportedMediaUrl('https://youtube.com/watch?v=jNQXAC9IVRw&si=shareToken'),
    'https://youtube.com/watch?v=jNQXAC9IVRw',
  );
});

test('rejects unsupported and local links', () => {
  assert.equal(extractSupportedMediaUrl('https://example.com/video'), null);
  assert.equal(extractSupportedMediaUrl('http://127.0.0.1:8000/api/health'), null);
});

test('shares images using their actual file type', () => {
  assert.equal(imageMimeType('file:///photos/pin.webp'), 'image/webp');
  assert.equal(imageMimeType('file:///photos/post.png'), 'image/png');
  assert.equal(imageMimeType('file:///photos/post.jpg'), 'image/jpeg');
});

test('accepts added platforms and rejects lookalike hosts', () => {
  for (const url of ['https://vimeo.com/123', 'https://www.dailymotion.com/video/x123', 'https://www.bilibili.com/video/BV123', 'https://b23.tv/abc']) {
    assert.equal(SecurityValidator.validateIncomingUrl(url).isValid, true);
  }
  for (const url of ['https://evilvimeo.com/123', 'https://bilibili.com.evil.example/video', 'https://notdailymotion.com/video']) {
    assert.equal(SecurityValidator.validateIncomingUrl(url).isValid, false);
  }
});
