# Android release and device testing

The app uses Expo SDK 57 and generated native projects. Do not edit `android/app/build.gradle` manually. `plugins/withReleaseSigning.js` configures production release signing after prebuild.

## Signing

EAS cloud builds (`eas build`) use the Android keystore managed by EAS credentials; `withReleaseSigning.js` skips the local signing block on EAS workers (`EAS_BUILD=true`) so it does not conflict with `android/app/eas-build.gradle`.

For local release builds, use the existing upload/release keystore. Store credentials outside this repository in `~/.config/snapdrop/signing.properties`, or point `SNAPDROP_SIGNING_PROPERTIES` to a private properties file containing:

```properties
storeFile=/absolute/path/to/existing-upload-key.jks
storePassword=YOUR_LOCAL_PASSWORD
keyAlias=YOUR_EXISTING_ALIAS
keyPassword=YOUR_LOCAL_PASSWORD
```

Restrict access to the file (`chmod 600`). Never commit credentials. A production release build fails if signing configuration is missing. Confirm the certificate matches the Play Console upload certificate before uploading.

## Production artifacts (does not publish)

```sh
APP_ENV=production NODE_ENV=production npx expo prebuild --platform android --no-install
cd android
APP_ENV=production NODE_ENV=production ./gradlew :app:assembleRelease :app:bundleRelease --max-workers=2
```

Back up any custom generated native configuration before prebuild. Set a suitable Android versionCode before the next Play upload.

## Isolated device testing

```sh
SNAPDROP_DEVICE_TEST=1 NODE_ENV=production npx expo prebuild --platform android --no-install
cd android
SNAPDROP_DEVICE_TEST=1 NODE_ENV=production ./gradlew :app:assembleRelease --max-workers=2
```

This creates `SnapDrop QA` with package `com.social_downloader.app.qa` and scheme `snapdrop-qa`. It bundles release-mode JavaScript, disables live ads, and explicitly uses the development certificate for isolated testing. It does not replace the installed production app or validate production signing. Never upload this QA artifact. Regenerate without `SNAPDROP_DEVICE_TEST` before building production artifacts.
