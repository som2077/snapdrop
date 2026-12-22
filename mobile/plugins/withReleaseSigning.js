const { withAppBuildGradle } = require("@expo/config-plugins");

// Keep credentials outside the repository and generated android/ directory.
module.exports = function withReleaseSigning(config) {
  // EAS Build restores its own managed keystore and injects signing config into
  // android/app/eas-build.gradle after prebuild. The local signing properties
  // are intentionally unavailable on EAS workers, so do not add a conflicting
  // signingConfig or preReleaseBuild check there.
  const isEasBuild =
    process.env.EAS_BUILD === "true" ||
    Boolean(process.env.EAS_BUILD_RUNNER);
  if (isEasBuild) return config;

  return withAppBuildGradle(config, (mod) => {
    const marker = "// SnapDrop release signing";
    if (mod.modResults.contents.includes(marker)) return mod;
    // Explicit QA package only: a local release-mode test can preserve the installed app.
    if (mod.android?.package === "com.social_downloader.app.qa") return mod;
    mod.modResults.contents += `
${marker}
def snapdropSigningFile = new File(System.getenv('SNAPDROP_SIGNING_PROPERTIES') ?: new File(System.getProperty('user.home'), '.config/snapdrop/signing.properties').absolutePath)
def snapdropSigning = new Properties()
if (snapdropSigningFile.isFile()) {
    snapdropSigningFile.withInputStream { snapdropSigning.load(it) }
}
def snapdropSigningReady = ['storeFile', 'storePassword', 'keyAlias', 'keyPassword'].every { snapdropSigning.getProperty(it) }
android {
    signingConfigs {
        snapdropRelease {
            if (snapdropSigningReady) {
                storeFile new File(snapdropSigning.getProperty('storeFile'))
                storePassword snapdropSigning.getProperty('storePassword')
                keyAlias snapdropSigning.getProperty('keyAlias')
                keyPassword snapdropSigning.getProperty('keyPassword')
            }
        }
    }
    buildTypes {
        release { signingConfig signingConfigs.snapdropRelease }
    }
}
tasks.configureEach { task ->
    if (task.name == 'preReleaseBuild') {
        task.doFirst {
            if (!snapdropSigningReady) {
                throw new GradleException('Release signing is missing. Configure SNAPDROP_SIGNING_PROPERTIES; debug signing is not allowed for release.')
            }
        }
    }
}
`;
    return mod;
  });
};
