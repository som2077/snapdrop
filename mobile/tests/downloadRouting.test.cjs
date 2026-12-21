const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
function api() {
  const source = fs.readFileSync(
    path.join(__dirname, "../src/services/api.ts"),
    "utf8",
  );
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const module = { exports: {} };
  const deps = {
    "expo-constants": { default: {} },
    "react-native": { Platform: { OS: "android" } },
    "./storage": { StorageService: {} },
    "./localExtractor": {},
    "./securityValidator": {
      SecurityValidator: {
        sanitizeFileName: (s) => s,
        sanitizeExtension: (s) => s,
      },
    },
  };
  new Function("require", "module", "exports", outputText)(
    (name) => deps[name],
    module,
    module.exports,
  );
  return module.exports.ApiService;
}
for (const [type, ext] of [
  ["video", "mp4"],
  ["image", "jpg"],
  ["audio", "mp3"],
]) {
  test(`device-compatible ${type} does not resolve a backend`, async () => {
    const service = api();
    service.getBackendUrl = async () => {
      throw new Error("backend contacted");
    };
    const url = `https://cdn.example.com/file.${ext}`;
    assert.equal(
      await service.getDownloadUrl(
        { type, ext, requires_proxy: false, url },
        "fixture",
      ),
      url,
    );
  });
}
test("forced fallback uses backend even for a direct video", async () => {
  const service = api();
  service.getBackendUrl = async () => "https://backend.example.com";
  const result = await service.getBackendProxyUrl(
    {
      type: "video",
      ext: "mp4",
      url: "https://cdn.example.com/file.mp4",
      requires_proxy: false,
    },
    "fixture",
  );
  assert.equal(new URL(result).pathname, "/api/stream");
});
test("audio requiring conversion uses backend", async () => {
  const service = api();
  service.getBackendUrl = async () => "https://backend.example.com";
  const result = await service.getDownloadUrl(
    {
      type: "audio",
      ext: "mp3",
      url: "https://cdn.example.com/file.m4a",
      requires_proxy: false,
    },
    "fixture",
  );
  assert.equal(new URL(result).origin, "https://backend.example.com");
});
