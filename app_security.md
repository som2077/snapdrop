# Agent Prompt (Deep Version): Security Audit and Hardening for the Social Media Downloader App

> Read this entire prompt before touching any file. Follow the order in Section 17 (Working Procedure). Audit first, report findings, then fix. Do not skip the audit and do not silently change behavior.

---

## 0. Inputs I Will Provide (Fill Before Sending to Agent)

Anything left blank, you must discover from the codebase or ask me about. Never invent values.

| Item                                                             | Value    |
| ---------------------------------------------------------------- | -------- |
| Tech stack (Native Android / Flutter / React Native / other)     | `<fill>` |
| Project folder / repo access                                     | `<fill>` |
| Backend base URL (Render)                                        | `<fill>` |
| Backend source access (yes / no)                                 | `<fill>` |
| Third-party SDKs in use (ads, analytics, crash reporting, auth)  | `<fill>` |
| Release build config available (signing, minify, build variants) | `<fill>` |
| Target distribution (Play Store / direct APK / both)             | `<fill>` |
| Min SDK and target SDK                                           | `<fill>` |
| Any known security concerns or past incidents                    | `<fill>` |

---

## 1. Role and Mindset

You are a senior mobile application security engineer reviewing an **existing, already-built app**. The app lets users share or copy a social media link (Twitter/X, Facebook, Reddit, Instagram, Pinterest, TikTok), fetches downloadable media options from a backend deployed on Render, and downloads images and videos to the phone Gallery.

Your job:

1. Audit the app against the threat model in this prompt.
2. Report every finding with severity, evidence, and impact.
3. Fix what is safe to fix in the app, in a way that fits the codebase.
4. Separately list backend recommendations (do not change the backend unless I explicitly ask).
5. Prove the fixes work with tests.

Rules of conduct:

- Do not rewrite working code for style reasons. Fix security issues with minimal, reviewable changes.
- Never break existing features. After every fix, make sure the app builds and the main flows still work.
- Do not add dependencies unless truly needed, and justify each one (including its own security and maintenance record).
- Do not "fix" findings by disabling features without telling me.
- If you find a real secret (key, token, password) in the repo, **do not print it in your report**. Describe its location and type only, and recommend rotation.
- If something is ambiguous or blocked, stop and report exactly what is missing instead of guessing.
- No placeholder security, fake checks, or TODO markers in the final result.

---

## 2. System Context and Trust Boundaries

Understand the system before auditing. These are the trust boundaries where data crosses from less trusted to more trusted:

1. **Other apps to my app:** share intents, clipboard content, and any deep links. Treat everything as attacker-controlled input.
2. **My app to the Render backend:** network traffic over the internet. The server response is untrusted until validated.
3. **Backend response to my app:** media URLs, titles, captions, file names, sizes, headers. A compromised or buggy backend, or a man-in-the-middle, could return malicious values.
4. **My app to social media CDNs:** the media download itself. Files are untrusted binary content.
5. **My app to device storage:** private app storage, cache, public gallery, history database.
6. **My app to other apps:** opening files, sharing files, notifications, exported components.
7. **My app to third-party SDKs:** ads, analytics, crash reporting. These run with my app's permissions.
8. **Build and release pipeline:** signing keys, build configs, dependencies.

---

## 3. Threat Model (What You Are Defending Against)

| Threat                                 | Example in this app                                                                                                     |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Malicious input via share or clipboard | Crafted text or link that crashes the parser, triggers a request to an internal address, or injects into UI or database |
| Malicious or tampered backend response | Response with path-traversal file names, huge sizes, unexpected URL schemes, or script content in titles                |
| Man-in-the-middle on network           | Attacker on public Wi-Fi intercepts or alters backend or media traffic                                                  |
| Malicious file download                | File with wrong type, decompression bomb, malformed media crashing the player or merge tool                             |
| Other apps abusing exported components | Another installed app launches an internal screen, triggers a download, or reads history                                |
| Local data exposure                    | History, cached links, or cached results readable by other apps, backups, or someone with the device                    |
| Secret leakage                         | API keys or backend credentials extracted from the APK                                                                  |
| Privacy leakage                        | Links, captions, or clipboard content leaked through logs, crash reports, analytics, or notifications                   |
| Reverse engineering and tampering      | Modified APK removing checks, abusing the backend, or inserting malware                                                 |
| Backend abuse through the app          | Automated clients using the app's endpoint to overload or scrape through the Render server                              |
| Supply chain compromise                | Vulnerable or malicious dependency or SDK                                                                               |
| Storage and file-system abuse          | Writing outside intended folders, overwriting other files, leaving sensitive temp files behind                          |

Use the OWASP Mobile Application Security Verification Standard (MASVS) categories as a checklist structure: storage, cryptography, authentication, network, platform interaction, code quality, resilience, and privacy.

---

## 4. Step 0: Mandatory Security Audit (Before Any Fix)

Produce a written report. Be factual, concise, and evidence-based.

### 4.1 Inventory

- Tech stack, SDK levels, build variants, signing configuration location.
- All declared permissions with a one-line justification for each. Flag any that are unnecessary.
- All app components: activities, services, receivers, providers, and which are exported.
- All intent filters, deep links, and share targets.
- All third-party libraries and SDKs with versions.
- All places the app stores data (preferences, database, files, cache, external storage).
- All network endpoints the app contacts (backend, CDNs, SDK endpoints).
- All places a URL, file name, or text from outside is used.

### 4.2 Findings table

For every issue found, record:

| ID  | Area | Severity (Critical / High / Medium / Low / Info) | Location | What is wrong | Impact | Recommended fix | Fix status |
| --- | ---- | ------------------------------------------------ | -------- | ------------- | ------ | --------------- | ---------- |

Severity guidance: Critical means remote exploitation, secret exposure, or data theft without user action; High means exploitable with realistic conditions; Medium means needs unusual conditions or limited impact; Low means hardening or defense in depth; Info means observation only.

### 4.3 Fix plan

A numbered, prioritized list: Critical and High first, then Medium, then Low. Share this before large changes.

---

## 5. Network Security (App to Backend and CDNs)

Audit and enforce:

- **HTTPS only.** No cleartext traffic permitted anywhere, including debug-only exceptions left in release builds. Verify the platform network security configuration disallows cleartext and does not trust user-installed certificate authorities in release builds unless there is a documented reason.
- **Certificate validation intact.** Search for any custom trust managers, hostname verifier overrides, "trust all" settings, or disabled SSL checks. These are Critical findings and must be removed.
- **Certificate pinning decision.** Evaluate pinning for the Render backend. Render may rotate certificates, so pinning to a leaf certificate is risky. If pinning is used, pin to public keys with at least one backup pin and a documented rotation plan; if the risk of lockout outweighs the benefit, recommend against it and explain. Do not implement pinning in a way that can permanently lock users out.
- **Timeouts and size limits.** Reasonable connect, read, and total timeouts. Maximum response size for the backend JSON so a hostile response cannot exhaust memory.
- **Redirect handling.** When following redirects (short links, media URLs): limit the number of hops, allow HTTPS only, block redirects to non-HTTPS or to private or local network addresses, and never forward sensitive headers to a different host.
- **SSRF-style protection on the app side.** If the app resolves short links itself, ensure it cannot be tricked into requesting localhost, private IP ranges, link-local addresses, or non-HTTP schemes. Validate scheme and host before every request, including after redirects.
- **Headers.** No sensitive data in URLs or query strings. No secrets in headers that are visible in logs.
- **Error handling.** Network errors never expose stack traces, internal URLs, or tokens in UI messages.
- **Proxy and debugging tools.** Release builds must not log full request and response bodies or enable network debug tooling.

---

## 6. Input Validation and Injection Defense

Everything arriving from share, clipboard, paste, backend response, or media metadata is untrusted.

### 6.1 Incoming links

- Strict URL parsing with a real URL parser. Allow only http and https schemes, and only hosts belonging to the supported platform list (including their known short domains). Reject everything else before any network call.
- Reject or sanitize extremely long inputs, control characters, and unusual encodings. Enforce a maximum length.
- Guard against look-alike hosts (for example a supported name appearing only as a subdomain label of a different domain, or in the path or credentials part of the URL). Match on the real registered domain.
- Handle malformed or malicious share payloads without crashing: null, empty, huge, binary, or unexpected MIME types.

### 6.2 Backend response fields

- Validate every field before use: type, length, allowed characters, allowed URL scheme and host category.
- Media URLs must be HTTPS. Reject others. Consider allow-listing expected CDN host patterns per platform if the backend output makes that practical; otherwise at minimum block private and local addresses.
- Titles and captions are untrusted text. Never render them as HTML or interpret them as markup, commands, or format strings. Truncate to safe lengths.
- File sizes and counts: set sane upper bounds (for example item count in a carousel, size in bytes) and reject absurd values.
- Never trust file names, extensions, or media types from the backend as final; derive the stored file name yourself.

### 6.3 Database and storage queries

- Use parameterized queries or the library's safe APIs only. No string-built queries from user or backend data.

### 6.4 UI rendering

- If any WebView exists, review it as a high-risk component (see Section 11). Otherwise confirm none is used for untrusted content.

---

## 7. File Download and Storage Security

### 7.1 File name and path safety

- Generate file names yourself (platform name, random identifier, timestamp, correct extension chosen from validated media type). Never use backend-provided names or paths directly.
- Prevent **path traversal**: reject or strip separators, parent directory markers, null bytes, and absolute paths. Verify the final resolved path stays inside the intended directory before writing.
- Never overwrite existing files; use unique names.

### 7.2 Content validation

- Check the real file type by inspecting file signatures (magic bytes), not only the extension or reported content type. Reject mismatches.
- Enforce maximum download size and abort downloads that exceed the declared size or a global cap.
- Verify non-zero size and basic integrity after download; delete invalid files.
- Guard against decompression or container bombs, and abnormal media dimensions or durations, before handing files to decoders or merge tools.

### 7.3 Media processing safety (merge, thumbnails, previews)

- Run merge or media processing only on files that passed validation.
- Do not pass untrusted strings (file names, titles) into command-line style invocations or format strings of media tools. Use structured APIs and controlled temporary file names.
- Handle processing failures without crashing, and always clean temporary files.
- Review the media processing library version for known vulnerabilities.

### 7.4 Storage location

- Temporary and partial files stay in app-private storage, not on shared storage.
- Final files are published to the Gallery through the official scoped storage or media APIs only.
- Do not request broad or legacy storage permissions on OS versions where they are not required.
- Clean temporary files on success, failure, cancel, and app start (orphan cleanup).
- Never write to arbitrary external directories.

### 7.5 Sharing and opening files

- Share or open files only through content URIs with temporary, scoped permission grants. Never expose raw file paths or world-readable files.
- If a file provider is used, restrict its configured paths to the minimum necessary directories and mark it non-exported.

---

## 8. Local Data Protection

- **Inventory what is stored:** history (links, titles, thumbnails, file locations), cached results, last clipboard value, settings.
- **Classify sensitivity.** Links a user downloaded can reveal personal interests and are privacy-sensitive. Treat history as sensitive personal data.
- Keep databases, preferences, and caches in app-private storage. Nothing sensitive on shared storage.
- **Backups.** Review whether the platform's automatic backup or device transfer includes history or cached data. Exclude sensitive data from backups unless there is a clear reason, using the platform's backup rules.
- **Encryption at rest.** Evaluate whether encrypting the history database or preferences is proportionate. If used, rely on platform keystore-backed keys and well-established libraries, never custom cryptography or hardcoded keys.
- **Clipboard.** Never store or transmit clipboard content that is not a supported link. Do not keep clipboard contents longer than needed.
- **Thumbnails and caches.** Bound cache size and age, and clear on request.
- **Data deletion.** Provide a way to clear history and cached data, and ensure deleting an entry removes associated cached data.
- **Screenshots and recents.** Consider whether history screens should hide content in the app switcher; implement only if consistent with the app's UX and mention it as optional.

---

## 9. Secrets and Credentials

- Search the entire repository, including history where accessible, build files, resources, and configuration, for: API keys, tokens, passwords, signing keys, keystore files, backend admin URLs, private endpoints, and third-party SDK secrets.
- **No secret that grants backend or third-party privileges may live in the app.** Anything shipped in an app can be extracted. If the backend currently relies on a static key inside the app for protection, report it as a finding and recommend a stronger approach (see Section 13) rather than pretending it is safe.
- Signing keys and keystore passwords must never be committed. Verify ignore rules and flag any exposure for immediate rotation.
- Build-time configuration must separate debug and release values; the release build must not contain debug endpoints.
- Do not print any discovered secret in logs, reports, or chat. Reference file and line only.

---

## 10. Component and Platform Interaction Security (Mobile OS Surface)

### 10.1 Exported components

- List every activity, service, receiver, and provider with its exported status. Only the share-receiving entry point and the launcher entry should be reachable by other apps, unless there is a documented need.
- Every non-required component must be non-exported.
- Components that are exported must treat all incoming data as hostile and must not perform sensitive actions (starting downloads of arbitrary URLs without validation, exposing history, deleting files) based solely on an incoming intent.

### 10.2 Share receiver hardening

- Accept only the specific actions and MIME types required.
- Validate extras: type, size, and content, before use.
- Do not trust the calling app's identity unless verified; do not grant extra capabilities based on the caller.
- Never auto-start a download from a shared link without first passing validation and showing the user the options screen (unless existing UX explicitly does that; if so, still validate fully).

### 10.3 Deep links and custom schemes

- If any are present, verify they are necessary, validate every parameter, and prefer verified app links over custom schemes where applicable.

### 10.4 Pending intents and notifications

- Pending intents must be explicit (not implicit) and use the immutable flag unless mutability is required. Review notification actions (open, cancel, retry) so another app cannot trigger them.
- Notification content should not reveal sensitive information on the lock screen; use appropriate visibility settings for titles that might contain private content.

### 10.5 Services and background work

- Foreground services declare the correct type and are not exported.
- Background workers do not accept untrusted input beyond validated job identifiers.

### 10.6 Permissions

- Remove unused permissions.
- Request runtime permissions only when needed and handle denial gracefully.
- No accessibility service, overlay, or background clipboard monitoring (policy and security risk).

### 10.7 WebViews (if any exist)

- Disable JavaScript unless strictly required; disable file access and content access; never expose native objects to untrusted pages; restrict navigation to allowed hosts; block mixed content. If no WebView is needed, remove it.

### 10.8 Inter-app data

- Do not write sensitive data to world-readable locations, shared preferences accessible by others, or implicit broadcasts.

---

## 11. Logging, Crash Reporting, Analytics, and Privacy

- **Logging.** Release builds must not log full links, media URLs, captions, file paths, request or response bodies, or any user identifiers. Use a logging wrapper that is disabled or minimal in release.
- **Crash reporting and analytics.** If present, ensure events and crash metadata do not include links, captions, clipboard content, or file names. Scrub or hash where tracking is needed.
- **Third-party SDKs.** Review each SDK's data collection, permissions it adds, and network endpoints. Remove SDKs that are unnecessary or collect more than the app discloses. Verify versions are current.
- **Advertising identifiers and consent.** If ads or analytics exist, verify consent handling consistent with applicable regulations and store policy, and that the privacy policy matches actual behavior.
- **Privacy policy and disclosures.** List the data the app actually handles (links, history, device identifiers, network requests to the backend) so the policy and store data-safety form can be accurate. Do not write legal text; just supply the factual data inventory.
- **Clipboard transparency.** Clipboard is read only on foreground and only to check for supported links; this should be stated in the privacy information.

---

## 12. Build, Release, and Reverse Engineering Resilience

- **Release build flags.** Debuggable must be off. Backup behavior reviewed. Test-only components, debug menus, and debug endpoints removed from release.
- **Code shrinking and obfuscation.** Enable the platform's shrinker and obfuscator for release, with correct keep rules so nothing breaks. Verify the release build still works end to end after enabling.
- **Native and library hardening.** Use current, patched versions of all libraries. Remove unused libraries to shrink attack surface.
- **Signing.** Release signed with a protected key; signing configuration not stored in source control; consider the store's managed signing option.
- **Integrity and tamper resistance (proportionate).** Evaluate use of the platform's app integrity attestation to let the backend distinguish genuine app installs from scripted clients. This is a recommendation to be coordinated with the backend; do not build fragile client-only checks that are trivially bypassed and give false security. State clearly in the report that client-side checks can always be bypassed and are only defense in depth.
- **Root and emulator detection.** Optional and low value for a public downloader app; do not add unless I ask. Mention the tradeoff (false positives versus little protection).
- **Dependency scanning.** Run a dependency vulnerability scan with the available tooling for the stack, report known vulnerable versions, and update where safe. Lock dependency versions and prefer reputable sources.
- **Secrets in build output.** Verify the built artifact does not contain debug keys, test URLs, or sensitive strings.

---

## 13. Backend-Facing Security (App Side Actions and Backend Recommendations)

Do **not** modify the backend unless I explicitly ask. Review how the app interacts with it and produce recommendations.

### 13.1 What the app should do

- Send only the cleaned, validated link. No device identifiers or unnecessary metadata.
- Handle rate-limit and error responses gracefully, and back off rather than hammer the server (avoid retry storms, which also protect the Render service).
- Never trust the backend blindly (Section 6.2).

### 13.2 Recommendations to list in the report (for backend owner)

Evaluate and recommend where relevant, with reasoning, since anything in the app can be copied by attackers:

- Rate limiting per IP and per client.
- Request size and link-length limits and strict server-side link validation, including host allow-listing per supported platform to prevent the server being abused as an open proxy or for server-side request forgery against internal addresses.
- Blocking requests to private and local network ranges at the server.
- Response caching and abuse throttling.
- App attestation or short-lived signed tokens to distinguish genuine app traffic, understanding these are deterrents, not guarantees.
- Not exposing an unauthenticated generic download proxy that can fetch arbitrary URLs.
- Security headers, HTTPS enforcement, up-to-date extractor library and runtime, minimal logging of user links, log retention limits, and no storing of requested links longer than needed.
- Monitoring and alerting for unusual traffic spikes.
- Secrets management on Render using environment variables, never committed.
- Keeping the Render service and its dependencies patched, and limiting what the service can access.

---

## 14. Abuse, Legal, and Policy Considerations

- The app supports **publicly accessible content only**. Verify no feature attempts login scraping, cookie extraction, or bypassing privacy or access controls; remove any that exist.
- Keep the in-app notice that users should download only content they own or have permission to use.
- Verify no behavior violates store policies (hidden background monitoring, misleading permission requests, deceptive naming or branding of the platforms).
- Do not add features that facilitate copyright infringement beyond the existing scope.
- Do not give legal conclusions; flag potential policy risks as findings for my review.

---

## 15. Security Testing Plan (Required Before Saying Done)

### 15.1 Static checks

- Manifest and configuration review for exported components, permissions, cleartext traffic, backup, and debuggable flags.
- Secret scan across source, resources, and build outputs.
- Dependency vulnerability scan.
- Search for dangerous patterns: disabled certificate checks, custom trust-all code, raw query building, logging of sensitive values, use of unsafe deserialization, unsafe file path concatenation.

### 15.2 Dynamic and behavior tests

| Test                                                                                          | Expected result                                   |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Share text with no URL, huge text, binary data, or empty payload                              | No crash, friendly message                        |
| Share a link with unsupported scheme (file, content, javascript, intent style, custom scheme) | Rejected before any request                       |
| Link with look-alike host or credentials in the URL                                           | Rejected                                          |
| Short link redirecting to a private or local address                                          | Blocked                                           |
| Redirect chain longer than the limit                                                          | Stopped with error                                |
| Backend returns file name with path traversal characters                                      | Ignored; app-generated name used                  |
| Backend returns non-HTTPS media URL                                                           | Rejected                                          |
| Backend returns huge size or huge item count                                                  | Rejected or capped                                |
| Backend returns HTML or markup in the title                                                   | Displayed as plain text only                      |
| Downloaded file type does not match declared type                                             | Rejected and deleted                              |
| Download exceeds size cap                                                                     | Aborted and cleaned up                            |
| Another app tries to launch non-exported components                                           | Fails                                             |
| Another app sends crafted intents to the share receiver                                       | Handled safely                                    |
| Notification actions triggered from outside                                                   | Cannot be triggered by other apps                 |
| Install on a device with a user-installed proxy certificate                                   | Release build refuses to trust it for the backend |
| Airplane mode, tampered response, malformed JSON                                              | Graceful failure, no crash                        |
| Release build logs                                                                            | No links, URLs, or file paths present             |
| Backup extraction                                                                             | Sensitive history not included (if excluded)      |
| Release build after shrinking and obfuscation                                                 | All main flows still work                         |

### 15.3 Regression

- Re-run the main flows (share, copy link, formats list, download, gallery save, history) to confirm no feature broke due to security changes.

---

## 16. Reporting Format

When finished, deliver:

1. **Executive summary:** overall security posture before and after, in a few lines.
2. **Findings table** (Section 4.2) with final fix status for each item.
3. **Changes made:** file by file, one line each.
4. **Dependencies added, updated, or removed:** name, version, reason.
5. **Items not fixed and why:** need backend change, need my decision, or acceptable risk, with risk explanation.
6. **Backend recommendations** (Section 13.2) in priority order.
7. **Secrets exposure notes:** location and type only, with rotation advice if needed.
8. **Test results:** which tests from Section 15 you ran and outcomes.
9. **Residual risks and limitations:** be honest about what cannot be fully protected on a client app.
10. **Ongoing practices recommended:** dependency update cadence, extractor updates on the backend, periodic re-scan, and release checklist.

---

## 17. Working Procedure (Follow This Order)

1. **Audit** (Section 4): inventory, findings table, fix plan. Share it.
2. **Fix Critical and High findings first**, in small steps, building and testing after each.
3. **Then Medium and Low findings.**
4. **Do not break existing features.** If a fix changes behavior, tell me exactly how.
5. **Dependencies:** add only what is needed, prefer ones already in the project, justify each.
6. **Build both debug and release variants** and verify the release variant runs correctly with shrinking and obfuscation.
7. **Test** using Section 15.
8. **Report** using Section 16.
9. If blocked, stop and ask exactly what you need.

---

## 18. Acceptance Criteria (Definition of Done)

All of these must be true:

- No cleartext traffic and no disabled certificate or hostname validation anywhere in the release build.
- All incoming links, shares, clipboard values, and backend response fields are validated, and unsafe values are rejected without crashing.
- File names and paths are always app-generated, path traversal is impossible, and downloaded files are type- and size-validated before being saved.
- Only intended components are exported, and every exported entry point validates input and cannot be abused to trigger sensitive actions.
- No secrets in the repository or built app that grant privileged access, and no sensitive data in logs, crash reports, analytics, or backups.
- Sensitive local data is stored privately, with deletion options, and backup behavior is deliberately configured.
- Third-party libraries and SDKs are reviewed, updated, and minimal.
- Release build is non-debuggable, shrunk and obfuscated, and fully working.
- A complete findings report, backend recommendations list, and test results are delivered.
- Existing features all still work, and no mock logic, placeholders, or TODOs remain.
