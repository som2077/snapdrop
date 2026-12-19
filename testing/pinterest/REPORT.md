# Pinterest and Spotify follow-up

Pinterest image sample `https://www.pinterest.com/pin/99360735523397542/`: yt-dlp treated the image pin as a broken video. The new fallback reads that pin's public image metadata. Complete JPEG download passed (HTTP 200, 46,381 bytes, 450×600).

Pinterest video sample `https://www.pinterest.com/pin/664281013778109217/`: the app offered video/audio metadata. The initial video download incorrectly saved a 1,283-byte HLS playlist as `.mp4`; the extractor now requires proxy conversion for HLS formats. Complete corrected MP4 passed (2,544,436 bytes, H.264/AAC, 57.77 s). Complete MP3 passed (461,705 bytes, 57.70 s). Results: `video-audio-fixed.json`; files: `live-pinterest-video.mp4`, `live-pinterest-audio.mp3`, `image.jpg`.

Spotify full tracks cannot be exported from a Spotify link through its official API. Its track preview field is deprecated, nullable, limited to 30 seconds, and cannot be offered as a standalone service. The app now gives a specific explanation for Spotify links instead of suggesting full-song download. Spotify's own Premium offline download remains in the Spotify app. No Spotify song file was downloaded.

Validation: backend 20/20 tests passed, TypeScript passed. Lint ran and remains failing with 65 errors and 49 warnings across the existing mobile code. These local changes have not been deployed to the hosted backend; no Pinterest phone Gallery test was performed in this run.
