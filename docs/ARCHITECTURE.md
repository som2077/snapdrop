# SnapDrop code layout

## Backend

- `backend/main.py`: API routes, HTTP errors, and rate limiting.
- `backend/extractor.py`: public post metadata and downloadable format selection.
- `backend/streamer.py`: direct media proxying and FFmpeg conversion.
- `backend/security.py`: URL checks and filename sanitization.
- `backend/tests/`: API, format, and security regressions. Keep tests out of runtime modules.

The extraction endpoint returns formats. The mobile app chooses one, then downloads a direct file or asks `/api/stream` to proxy, mux, or transcode it. Stream URLs are checked before use; HTTP proxy redirects are checked again before following them.

## Mobile

- `mobile/src/app/`: Expo Router screens only.
- `mobile/src/components/`: reusable UI and modals.
- `mobile/src/services/api.ts`: backend discovery and API URL construction.
- `mobile/src/services/downloadManager.ts`: transfer, file verification, gallery save, and history write.
- `mobile/src/services/gallery.ts`: one path for media permissions, library saving, and album placement.
- `mobile/src/services/storage.ts`: local settings, sites, and download history.
- `mobile/src/utils/`: parsing shared social links and choosing image MIME types.
- `mobile/tests/`: unit tests for pure logic.

When a platform changes its page or media format, update extraction in `backend/extractor.py` and add a focused regression in `backend/tests/`. When a shared link is parsed incorrectly, update `mobile/src/utils/sharedUrl.ts` and `mobile/tests/`.

## Verify locally

```bash
cd backend
./.venv/bin/python -m unittest discover -v

cd ../mobile
npm run test:unit
npx expo lint
npx tsc --noEmit
npx expo-doctor
CI=1 npx expo export --platform android --output-dir /tmp/snapdrop-export
```

An Android bundle export checks JavaScript packaging; gallery saving and playback still require a device test. Public platform downloads may change when providers change their pages or access rules.
