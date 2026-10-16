# Agent Prompt: Complete the Social Media Downloader Flow (Share + Copy Link + Formats + Download)

## 1. Your Role

You are a senior mobile engineer working inside my existing, already-built app. Your job is **not** to build a new app. Your job is to **audit what exists, find what is missing or broken, and implement the missing parts** so the full downloader flow works end to end.

Do not rewrite working parts. Do not change the project structure, naming style, state management approach, or UI theme unless it is required to make this feature work. Match the conventions already used in the codebase.

---

## 2. Current Situation

- The app is already created and running.
- The **backend is already deployed on Render** and the app is already connected to it.
- The backend takes a social media post link and returns metadata plus the available media formats for that post.
- The feature described below is **not fully implemented in the app yet**. Some pieces may exist partially. You must check first and implement only what is missing or fix what is broken.

---

## 3. Goal (What the User Must Be Able To Do)

Supported platforms: **Twitter/X, Facebook, Reddit, Instagram, Pinterest, TikTok , youtube .**
Supported content: **images and videos** (including multi-item posts such as carousels or galleries).

Two ways to start a download:

1. **Share flow:** In any of those apps the user taps Share, picks my app from the share sheet, and my app opens, receives the link automatically, fetches the post, and shows every available download option.
2. **Copy-link flow:** The user copies a post link in any of those apps, opens my app, and the app detects the link (or the user pastes it), fetches the post, and shows every available download option.

After the options are shown, the user picks a format or quality and the file downloads in the background and appears in the phone gallery.

---

## 4. Step 0: Mandatory Audit (Do This Before Writing Anything)

Inspect the project and write a short report for me covering:

1. **Tech stack and platform:** native Android, Flutter, React Native, or other. Language, min and target SDK, build system. Follow whatever is used. Do not assume.
2. **Architecture in use:** how screens, state, networking, and storage are organized.
3. **Backend contract:** find the existing network layer and identify the base URL, the endpoint(s) the app already calls, the request shape, and the response shape (fields for title, thumbnail, duration, formats, urls, sizes, resolutions, audio/video flags, image lists). Treat this as the source of truth. Do not invent endpoints or fields.
4. **What already works:** link input, share receiving, clipboard handling, result UI, download logic, storage saving, history. Mark each one as **Done, Partial, Broken, or Missing**.
5. **Manifest, permissions, and configuration** currently declared.
6. **Gaps list:** a clear checklist of what you will implement or fix.

Only after this audit, start implementing. Keep the audit summary short and factual.

---

## 5. Required Architecture (Layers and Responsibilities)

Implement or complete the following layers. Use existing ones if they already exist.

### 5.1 Entry Layer (how a link enters the app)

**A. Share receiver**

- Register the app as a share target for plain text so it appears in the system share sheet of the other apps.
- Many apps share text that contains a caption plus the URL, not only the URL. The receiver must pull the link out of any shared text.
- Handle both cases: app is closed (cold start) and app is already open (new intent while running). The second case is commonly missed.
- A shared link must go to the same processing pipeline as a pasted link. No duplicate logic.
- Avoid processing the same intent twice after screen rotation or app resume.

**B. Copy-link detection**

- When the app comes to the foreground, read the clipboard once, check if it contains a supported link, and if so show a clear prompt such as "Link detected, fetch?" or fetch automatically depending on the app's existing UX.
- Respect modern OS clipboard restrictions: background clipboard reading is blocked on recent Android versions, so reading must happen only when the app is in the foreground. Do not use accessibility services or hacks for this.
- Do not re-trigger for a link that was already handled. Remember the last processed clipboard value.

**C. Manual paste**

- A visible input field with a paste button and a fetch button, using the same pipeline.

### 5.2 Link Processing Pipeline

Run these steps in order for every incoming link regardless of how it arrived:

1. **Extract** the URL from raw text, trimming extra words, whitespace, and tracking parameters where safe.
2. **Validate** that it is a supported platform link. If not, show a friendly message listing the supported platforms.
3. **Detect the platform** (Twitter/X, Facebook, Reddit, Instagram, Pinterest, TikTok), including common variants: x.com and twitter.com, short links, mobile links, share links, and regional or app-specific short domains.
4. **Short link handling:** if the platform uses short or redirect links, either resolve them in the app or rely on the backend, whichever the backend already supports. Check the backend behavior first.
5. **Send to backend** using the existing network layer.
6. **Map the response** into a clean internal model used by the UI. The UI must never depend directly on raw backend JSON.

### 5.3 Backend Integration Rules (Render)

- **Do not break or change the existing backend contract.** If you believe the backend needs a change, do not silently assume it. List it clearly in your final report as a recommendation.
- Render free or low tier services can **sleep and cold start**, causing the first request to take a long time. Handle this properly: show a loading state with a helpful message such as "Server is waking up, please wait", use sensible timeouts (longer for the first request), and retry automatically a limited number of times with backoff.
- Handle all failure types separately with clear user messages: no internet, timeout, server error, unsupported or private post, post deleted, rate limited, empty result.
- Never hardcode secrets or tokens in the app. Use the existing config approach for the base URL.
- Cache the last successful result per link in memory (and optionally on disk) for a short time so reopening the same link does not call the server again.

### 5.4 Result Screen (Show All Download Formats)

After a successful fetch, show a result screen or bottom sheet that includes:

- **Thumbnail, title or caption (trimmed), author if available, duration for videos, and the source platform.**
- **For videos:** a list of every available quality option from the backend, showing resolution (for example 1080p, 720p, 480p), file type, and file size when available. Sort from best to lowest quality. Mark the best option as recommended.
- **Audio only option** if the backend provides it.
- **For images:** every available image, with the highest resolution as the default. Show a preview.
- **Multi-item posts (carousel, gallery, multiple images or videos):** show each item separately with its own preview and download button, plus a **Download All** option and the ability to select multiple items.
- **Separate audio and video streams:** some platforms provide video without sound and audio separately. If the backend returns them separately, the app must either request the merged option if available or merge the streams on device after download, so the final file has sound. Check which one the backend supports and implement accordingly. Never save a silent video without telling the user.
- Hide or disable options that cannot be downloaded, and explain why when relevant.
- A clear primary action per option (Download) and clear state after tapping (queued, downloading, completed, failed).

### 5.5 Download Engine

- Downloads must continue **in the background** and survive the app being closed or the screen turning off. Use the platform's proper background mechanism and a foreground notification where required.
- Show a **notification** with progress, plus completed and failed states. Tapping a completed notification opens the file.
- Show **in-app progress** on the result screen and in history.
- Support **cancel** and **retry**. Support **pause and resume** if the existing architecture makes this reasonable.
- Support multiple simultaneous downloads with a sensible limit and a queue.
- Add any headers the media servers need (for example a user agent or referer) if the backend provides them or if downloads fail without them. Investigate rather than guess.
- Handle **streaming playlist formats** (segmented video) if the backend returns them, either by downloading and merging or by requesting a direct file format instead.
- Validate the downloaded file (non-zero size, expected type). Delete partial or corrupt files on failure.
- Generate safe, unique file names (platform, short id, timestamp) and avoid overwriting existing files.
- Handle expiring media URLs: social platforms often give temporary links. If a link has expired, re-fetch from the backend and retry once automatically.

### 5.6 Storage Layer

- Save finished files to the **public gallery** using the correct modern storage approach for each OS version (scoped storage on recent Android, legacy permission handling only on old versions). Do not request broad storage permissions on versions where they are not needed.
- Images go to the pictures collection and videos to the movies collection, inside an app-named folder, so they show up in the Gallery app immediately.
- Trigger a media refresh where needed so the file appears at once.
- Handle low storage, permission denial, and write failures with clear messages.

### 5.7 History and Local Data

- Keep a local history of downloads with link, platform, thumbnail, type, quality, status, date, and file location.
- History screen shows status, allows open, share, delete, and re-download.
- Handle files that were deleted outside the app (mark as missing instead of crashing).

### 5.8 State and UX Rules

- Clearly separated states: idle, link detected, loading, loaded, error, downloading, completed.
- The UI must never freeze. All network, disk, and processing work runs off the main thread.
- Survive rotation, process death, and returning from the background without losing the current result or download state.
- Keep the experience fast: the share flow should go from tapping Share to seeing options with minimal extra taps.

---

## 6. Platform-Specific Notes (Handle Conceptually, Verify Against the Backend)

- **Twitter/X:** posts can contain several images or videos, and videos come in several qualities. Both x.com and twitter.com links are common.
- **Facebook:** has many link types (watch links, reels, share links, short links). Videos may offer different qualities. Private or group content will not work.
- **Reddit:** videos often have audio separate from video, and posts can be galleries. Handle the audio merge requirement carefully.
- **Instagram:** posts, reels, and carousels. Private accounts will not work. Carousels need multi-item selection.
- **Pinterest:** images and videos, with short pin links that need resolving.
- **TikTok:** short links are very common, and the share option may include a watermarked and a non-watermarked version depending on what the backend returns. Show whatever the backend provides without inventing options.

For each platform, test with at least one image post and one video post, and one multi-item post where the platform supports it.

---

## 7. Permissions and Configuration

- Request only permissions that are truly required for the target OS versions. Request them at the moment they are needed and explain why.
- Add notification permission handling for recent OS versions.
- Declare the share target and any foreground service types properly in the manifest or platform configuration.
- Make sure network security settings allow the Render HTTPS backend and nothing insecure is enabled.

---

## 8. Edge Cases You Must Handle

- Link with extra text around it, or multiple links in one share.
- Same link shared twice quickly.
- Unsupported or private post, deleted post, age-restricted post.
- Backend returns an empty formats list or a partially missing field.
- Very large videos and slow networks.
- Network switch during a download.
- App killed during a download.
- Device storage full.
- User denies notification or storage permission.
- Expired media URL.
- Share received while the app is already open on a different screen.

---

## 9. Legal and Policy Boundaries

- Only support **publicly accessible content**. Do not add login scraping, cookie extraction, or any way to bypass privacy settings.
- Show a short, non-intrusive notice in the app that users should download only content they own or have permission to use, and that platform terms and copyright apply.
- Do not add behavior that could violate store policies (for example hidden background clipboard monitoring or accessibility-based tricks).

---

## 10. How You Must Work

1. **Audit first** and share the short report (Section 4).
2. **Plan** the changes as a small checklist before implementing.
3. **Implement in small, logical steps**, reusing existing code, models, and styles.
4. **Do not break existing features.** If you must refactor something, keep the change minimal and explain why.
5. **Make sure the project builds and runs** after your changes. Fix compile errors, lint errors, and missing dependencies yourself.
6. Add only the dependencies that are truly needed, and prefer ones already in the project.
7. If something is blocked or ambiguous (for example the backend does not return what the UI needs), **stop and tell me exactly what is missing** instead of guessing.
8. Do not leave placeholder or mock logic, TODOs, or fake data in the final result.

---

## 11. Testing Checklist (Verify Before Saying Done)

- Share from each of the six platforms into the app: link received and options shown.
- Copy link from each of the six platforms, open the app: link detected or paste works and options shown.
- Image download works and appears in the Gallery.
- Video download works, has sound, and appears in the Gallery.
- Multi-item post: single download, multi-select, and Download All all work.
- Download continues with the app in the background and the screen off.
- Notification shows progress, completion, and opens the file.
- Cancel and retry work.
- Render cold start does not crash the app and shows a proper waiting message.
- Error cases from Section 8 show friendly messages and no crashes.
- Works on at least an older and a newer OS version for storage and permissions.
- Rotation and returning from the background do not lose state.

---

## 12. Final Deliverable

When finished, give me:

1. **What you found** (audit summary) and **what you changed** (file by file, short).
2. **What was already working** and left untouched.
3. **Any backend changes or fixes you recommend** (do not apply them unless I ask).
4. **Known limitations** per platform.
5. **How to test** each flow, step by step.

**Definition of done:** a user can share from or copy a link in Twitter/X, Facebook, Reddit, Instagram, Pinterest, or TikTok, see all available image and video formats in my app, download in the background with progress, and find the file in the phone gallery, with errors handled gracefully.
