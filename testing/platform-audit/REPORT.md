> Follow-up fixes and newer verification: [testing/fixes/REPORT.md](../fixes/REPORT.md). The findings below describe the original pre-fix audit.

# SnapDrop platform audit — 2026-12-18

## Verified scope

Tested the deployed backend at https://snapdrop-yu8c.onrender.com, the actual mobile URL validator, local backend fixtures, and existing backend tests. Successful samples were downloaded completely to this directory and inspected using ffprobe; full decode results are in `decode-results.json`.

These results establish sample-specific extraction and desktop downloads through the app's download routes. They do **not** establish that every post, every quality, private content, Android playback, or Gallery saving works. A connected Android A069 device has `com.socialdownloader.app` installed; no Android UI/Gallery end-to-end test was performed. Initial sandbox DNS/socket failures were resolved by running approved checks outside the sandbox. The previous report's claim that live access was unavailable is superseded.

## Requested platforms: actual live results

| Platform | App accepts link | Video | MP3 audio | Finding |
| --- | --- | --- | --- | --- |
| Instagram | Yes | Verified, 5,302,712 bytes | Verified, 1,101,915 bytes | Complete 137.69-second video (VP9/AAC in MP4) and 137.72-second MP3 |
| Twitter/X | Yes | Verified, 419,118 bytes | Verified, 240,646 bytes | Complete 30.11-second H.264/AAC MP4 and 30.07-second MP3; two older samples failed |
| YouTube | Yes | Blocked before download | Blocked before download | Both samples returned HTTP 422 with YouTube bot/sign-in challenge |
| Facebook | Yes | Failed extraction | Failed extraction | Both samples returned HTTP 422, `Cannot parse data` |
| Twitch clips | **No** | Backend verified, 16,299,328 bytes | Manual backend conversion verified, 513,581 bytes | App rejects domain; extractor offers video only despite AAC audio being present. Manual audio request proves conversion is available, but not exposed by app |
| Snapchat Spotlight | **No** | Blocked before download | Blocked before download | Both samples returned HTTP 422 wrapping upstream HTTP 403; app also rejects domain |

Instagram and Twitter audio tests selected the offered 70K MP3 option; Twitch manual conversion used 128K. All offered bitrates and resolutions have not been tested. Downloaded video samples contain audio. Twitch clip results do not establish VOD/live-stream support; local extractor explicitly rejects active live streams.

## Reproducible samples and evidence

- YouTube: https://www.youtube.com/watch?v=jNQXAC9IVRw and https://www.youtube.com/watch?v=WG8y1_y-kPw
- Instagram: https://www.instagram.com/nasa/reel/Dbdvl-LPCI2/ — returned title `Video by grahamraabe`; do not infer ownership from the username in the supplied path.
- Twitter successful: https://twitter.com/oshtru/status/1577855540407197696
- Twitter failures: https://twitter.com/giphz/status/657991469417025536 (`No video could be found`) and https://twitter.com/starwars/status/665052190608723968 (legacy amplify URL returns 500).
- Facebook: https://www.facebook.com/NASA/videos/10154861046561772/ and https://www.facebook.com/radiokicksfm/videos/3676516585958356/
- Twitch: https://clips.twitch.tv/FaintLightGullWholeWheat
- Snapchat URLs and failures: `live-results.json`, `retry/results.json`.

Samples came from public web search and the installed yt-dlp extractor test fixtures. NASA's Facebook archive reference: https://science.nasa.gov/resource/cassini-facebook-qa/ . Fixture references are test inputs, not guarantees that older posts remain available.

Evidence: `live-results.json`, `retry/results.json`, `retry/additional-results.json`, `twitch-manual-audio.json`, `decode-results.json`. Reusable six-platform runner: `live_check.py`. It enforces download size/time limits and reports failures rather than treating extraction alone as a successful download.

## Local checks and confirmed defects

- `python3 testing/platform-audit/check_backend.py`: **12/14 passed**, with mocked metadata. These are not live platform successes.
- **Audio-only metadata can produce a fake MP4 video option** in the universal fallback.
- **Direct video metadata without a formats list is classified as an image** before the fallback can process it.
- Existing backend unittest suite: **13/14 passed**; Reddit's live sample requires authentication. Some streaming tests only construct generators, so they do not establish completed downloads.
- Mobile TypeScript check: **passed**, no diagnostics.
- Lint: **not completed**. ESLint/config were missing; Expo tried to install them in the restricted network environment. The install was stopped and its package.json dependency additions were removed; package-lock.json remained unchanged.
- Additional source finding: `audio_fast` is always labeled M4A even when its source is another container or a combined video/audio stream. The proxy converts all `type=audio` requests to MP3 even when the requested filename ends in `.m4a`. Container/extension alignment needs correction; this path was not verified by a full M4A download in this audit.
- Desktop startup uses default port **8765**, whereas app discovery probes **8000**. The connected phone currently has only Metro port **8081** reverse-mapped. Local backend access needs matching port/settings and ADB reverse or a reachable LAN address.

No production downloader code was changed or deployed in this audit.

## Other platforms: validator only

YouTube Music, TikTok, Pinterest, Reddit, LinkedIn and `threads.net` pass the app validator; successful live downloads were not established for these in this run. SoundCloud, Spotify, Apple Music, Bandcamp, Vimeo, Dailymotion and `threads.com` are rejected. WhatsApp has a separate local status-saving screen, not a URL-based music downloader.

## Recommended next work

1. Fix the reproduced format classification issues, Twitch missing audio option, and M4A/container mismatch.
2. Add Twitch domain support after wiring the tested backend video/audio flow. Snapchat needs both domain support and resolution of the upstream 403; accepting its URL alone will not fix downloading.
3. Diagnose YouTube using an authorized local authentication session if needed; do not paste passwords or cookies into chat. Authentication is not a guaranteed fix for hosting/IP challenges. Compare local and deployed extractor versions and runtime configuration before changing dependencies.
4. Re-test Facebook with current public posts and inspect the deployed yt-dlp version/extractor behavior.
5. Add clear platform/error status in the app: unsupported link, login required, removed post, or extractor failure. Add download retry/queue after core reliability fixes.
6. Complete Android screen → format selection → download → playback/Gallery verification for successful samples, including permissions and interrupted downloads.
