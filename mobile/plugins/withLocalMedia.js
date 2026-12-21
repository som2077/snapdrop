const {
  withMainApplication,
  withDangerousMod,
  withAndroidManifest,
} = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");

module.exports = function withLocalMedia(config) {
  config = withAndroidManifest(config, (mod) => {
    const permissions = mod.modResults.manifest["uses-permission"] || [];
    const name = "android.permission.WRITE_EXTERNAL_STORAGE";
    const existing = permissions.find(
      (item) => item.$?.["android:name"] === name,
    );
    if (existing) {
      delete existing.$["tools:node"];
      existing.$["android:maxSdkVersion"] = "28";
    } else
      permissions.push({
        $: { "android:name": name, "android:maxSdkVersion": "28" },
      });
    mod.modResults.manifest["uses-permission"] = permissions;
    return mod;
  });
  config = withMainApplication(config, (mod) => {
    const packageName = mod.android?.package || "com.social_downloader.app";
    let source = mod.modResults.contents;
    if (!source.includes("add(LocalMediaPackage())")) {
      if (!source.includes("PackageList(this).packages.apply {")) {
        throw new Error("Cannot register LocalMediaPackage in MainApplication");
      }
      source = source.replace(
        "PackageList(this).packages.apply {",
        "PackageList(this).packages.apply {\n          add(LocalMediaPackage())",
      );
    }
    if (!source.includes("package " + packageName)) {
      source = source.replace(/^package .+$/m, "package " + packageName);
    }
    mod.modResults.contents = source;
    return mod;
  });
  return withDangerousMod(config, [
    "android",
    async (mod) => {
      const packageName = mod.android?.package || "com.social_downloader.app";
      const root = mod.modRequest.projectRoot;
      const dest = path.join(
        mod.modRequest.platformProjectRoot,
        "app/src/main/java",
        ...packageName.split("."),
      );
      fs.mkdirSync(dest, { recursive: true });
      for (const name of ["LocalMediaModule.kt", "LocalMediaPackage.kt"]) {
        const source = fs
          .readFileSync(path.join(root, "native/local-media", name), "utf8")
          .replace(
            "package com.social_downloader.app",
            "package " + packageName,
          );
        fs.writeFileSync(path.join(dest, name), source);
      }
      return mod;
    },
  ]);
};
