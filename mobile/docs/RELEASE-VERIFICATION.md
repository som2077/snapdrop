# Release verification

## Verified before device run

- TypeScript and Expo lint passed.
- 15 unit tests passed, including direct video/image/audio routing, forced proxy fallback, and audio conversion routing.
- Live backend `/api/health` returned healthy, with ffmpeg available.
- Connected device: A069, Android 17.
- Existing installed package is debug signed. QA uses a separate package to preserve its data.

## Known release blockers

- Existing production keystore path and local credential file are pending from the owner. No new production key was generated. Production signing plugin refuses missing credentials and never falls back to the debug certificate.
- Live YouTube extraction for `https://www.youtube.com/watch?v=jNQXAC9IVRw` returned HTTP 422 with a sign-in requirement. YouTube success is not verified.
- A QA release-mode APK is not a production-signed APK. QA disables live ads and uses `com.social_downloader.app.qa`.

No Play Store publication or remote release changes were performed.
