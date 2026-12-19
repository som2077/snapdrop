const { withMainApplication, withDangerousMod } = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");

module.exports = function withLocalMedia(config) {
  config = withMainApplication(config, mod => {
    const packageName = mod.android?.package || "com.socialdownloader.app";
    let source = mod.modResults.contents;
    if (!source.includes("add(LocalMediaPackage())")) {
      if (!source.includes("PackageList(this).packages.apply {")) {
        throw new Error("Cannot register LocalMediaPackage in MainApplication");
      }
      source = source.replace("PackageList(this).packages.apply {",
        "PackageList(this).packages.apply {\n          add(LocalMediaPackage())");
    }
    if (!source.includes("package " + packageName)) {
      source = source.replace(/^package .+$/m, "package " + packageName);
    }
    mod.modResults.contents = source;
    return mod;
  });
  return withDangerousMod(config, ["android", async mod => {
    const packageName = mod.android?.package || "com.socialdownloader.app";
    const root = mod.modRequest.projectRoot;
    const dest = path.join(mod.modRequest.platformProjectRoot, "app/src/main/java", ...packageName.split("."));
    fs.mkdirSync(dest, { recursive: true });
    for (const name of ["LocalMediaModule.kt", "LocalMediaPackage.kt"]) {
      const source = fs.readFileSync(path.join(root, "native/local-media", name), "utf8")
        .replace("package com.socialdownloader.app", "package " + packageName);
      fs.writeFileSync(path.join(dest, name), source);
    }
    return mod;
  }]);
};
