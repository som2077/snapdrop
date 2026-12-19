# Remaining platform tests

Tested public samples against the local backend on 2026-12-19. `remaining-results.jsonl` in the parent testing directory contains extraction results; JSON files and downloaded media in this directory record complete transfer/probe results. These are sample results, not whole-platform guarantees. Android Gallery saving was not repeated in this run.

| Platform/sample | Extraction | Complete file verification |
| --- | --- | --- |
| Reddit video (`r/videos/comments/6rrwyj`) | video + MP3 | MP4 H.264/AAC 11.72s and MP3 11.89s passed |
| Reddit image (`r/aww/comments/gm4bqf`) | image | JPEG 1800×1800, 288,969 bytes passed |
| LinkedIn MathWorks post (`activity-7151241570371948544`) | video, after retry audio option | MP4 H.264/AAC 161.87s passed; MP3 161.91s passed using the extracted video URL and backend transcode route. One repeat extraction returned 422, then a later repeat succeeded: reliability varies. |
| Instagram NASA Hubble photo (`/p/CN4_Lq-rUPV/`) | photo fallback added | JPEG 640×640, 32,497 bytes passed |
| Pinterest photo sample | existing fallback | JPEG 450×600, 46,381 bytes passed again |
| TikTok three public video samples | connection timeout | no file verified |
| Threads `.com`/`.net` NASA samples | unsupported URL or invalid-post redirect | no file verified |
| X/Twitter image sample (`giphz` post) | post says media unavailable | no image file verified |

LinkedIn MP4 had AAC audio, but the original metadata omitted `acodec`. The extractor now exposes MP3 for its progressive MP4s as it does for Twitch and Facebook. Instagram image posts were rejected by yt-dlp's video extractor; the public post's `og:image` is now used as a photo fallback. The fallback also continues to handle Pinterest photo pins.

Facebook image, Snapchat image, TikTok image, LinkedIn image and Threads video/audio were not confirmed from usable public sample posts. A Spotlight video is not an image post; a LinkedIn sample labeled as image turned out to be video. Do not infer support from URL acceptance.

Checks after changes: backend 20/20 passed; TypeScript passed. Mobile lint ran and remains failing with 65 errors and 49 warnings across the app. Changes are local and are not deployed to the hosted backend.
