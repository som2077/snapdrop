# Downloader fixes and verification — 2026-12-18

Changes are in the local workspace and running development backend at port 8000. No hosted deployment or release APK was published.

## Fixes
- Current yt-dlp (2026.12.12) with EJS and curl-cffi; maintained YouTube client defaults instead of forced old clients. Production Docker uses Node 22 for challenge solving.
- Facebook uses browser-compatible HTTP transport and exposes audio for progressive MP4 metadata with missing codec information.
- Twitch and Snapchat domains pass app validation. Twitch progressive clips expose video, MP3 and M4A.
- Snapchat fallback parses current public Next.js Flight data, matches the exact requested snap ID, and never substitutes a recommendation. Removed/unavailable posts still return an error.
- Audio-only metadata no longer creates video options; direct video metadata is no longer mistaken for an image.
- M4A requests produce AAC in an MP4 container with audio/mp4 MIME; MP3 requests produce real MP3. Audio always uses conversion proxy.
- Format picker only displays extracted formats, rather than inventing resolutions/audio tracks. Unknown resolution is labeled Original.
- Gallery save uses the existing SnapDrop album and reports whether saving succeeded. Audio is indexed in Music. A failed gallery save no longer claims success; the file remains in app Downloads.
- Non-success download HTTP responses trigger the existing proxy retry. Local startup now matches the app's port 8000 discovery.
- Blocking extraction runs in FastAPI's threadpool; errors for login/blocked/unavailable posts are clearer.

## Live public sample results
| Platform | Video | MP3 | Scope |
|---|---|---|---|
| YouTube | Pass | Pass | Local backend, complete files inspected and decoded |
| Twitch clip | Pass | Pass | Local backend AND actual app download/Gallery/audio-library save |
| Facebook | Pass | Pass | Local backend; old unavailable posts still fail correctly |
| Snapchat Spotlight | Pass | Pass | Local backend, exact-ID fallback on a currently public post |

Twitch M4A also passed: audio/mp4 response, AAC-only stream, 32.064 seconds. MP3 saved by the phone is 513,581 bytes; video is 16,299,328 bytes.

Sample URLs and full results are in live-results.json, facebook-final.json and facebook-snapchat-downloads.json. The latter records Facebook before the final missing-audio correction; facebook-final.json supersedes it for Facebook. URL acceptance was separately verified against the real app validator (validator.json). Initial audit runner had hardcoded old Twitch/Snapchat rejection flags; these were corrected for this run, and the runner now directs callers to separate validator results.

## Android saving evidence
Device: connected A069, package com.socialdownloader.app, Metro development app using USB reverse port 8000.

Video downloaded through SnapDrop's MP4 button, then Android permission was approved to move it into the album:
- Pictures/SnapDrop/EA_Play_2016_Live_from_the_Novo_Thea_1797599457329.mp4
- MediaStore size: 16,299,328 bytes; pulled back as phone-twitch-video.mp4 and fully decoded successfully.

Audio downloaded through SnapDrop's Classic MP3 button:
- Music/EA_Play_2016_Live_from_the_Novo_Thea_1797599944370.mp3
- MediaStore size: 513,581 bytes; app showed “Saved to your device audio library and Downloads.”
- Pulled back as phone-twitch-audio.mp3; codec/duration in phone-audio-probe.json.

## Checks
- Backend suite: 20/20 passed (all-tests.txt).
- Original offline format audit: 14/14 passed after fixes.
- TypeScript: passed, no diagnostics (typecheck.txt).
- Complete decoding of downloaded samples and phone video: passed (decode-results.json).
- Lint ran, but does not pass: 66 errors and 42 warnings, mainly React hooks/ref/compiler patterns elsewhere and in existing animation code (lint-final.txt). No lint rules were disabled to conceal these.

## Limits
Results apply to public sample posts, not every post, private content, live streams or every quality. Hosted Render backend remains unchanged; cloud IP challenges may differ from the tested local connection. Phone end-to-end saving was exercised on Twitch; the other platforms were validated through the local API and full downloaded files. No passwords/cookies were needed for the passing samples.

## Phone playback
Both saved Twitch files were opened from SnapDrop's Library. Video rendered the downloaded clip in the native player (phone-playback.png); MP3 opened the music player with its active Pause control (phone-audio-playback.png). The MP3 was also fully decoded after pulling it from Music. Playback was paused and the phone returned to Library. Audible speaker output was not independently recorded. An attempted audio UI XML dump could not reach idle state during animation; playback-audio.xml is stale and is not evidence of the audio screen—use the screenshot instead.

Pinterest/Spotify follow-up: [testing/pinterest/REPORT.md](../pinterest/REPORT.md).
