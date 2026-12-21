const { withAppBuildGradle } = require("@expo/config-plugins");

// Keep credentials outside the repository and generated android/ directory.
module.exports = function withReleaseSigning(config) {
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
