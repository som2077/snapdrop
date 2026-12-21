# SnapDrop Play release checks

- Host `mobile/privacy-policy.html` at a public HTTPS URL. Add that exact URL to Play Console and to the app's Settings before submitting.
- Verify the publisher name, privacy contact, server logging/retention, Google ads behavior and SDK disclosures. Update the privacy page and Play Data safety form to match the released build.
- Declare that the app contains ads. Replace Google test ad IDs with production IDs only after checking AdMob policy and consent requirements for each release region.
- Review all logos, platform names, artwork and store text for licenses and false affiliation. Avoid claims that encourage unauthorized downloads. Check each supported platform's terms.
- Build a signed release AAB, inspect its merged Android manifest, and confirm it lacks broad media read and all-files permissions. Test saving, notifications and denial paths on Android 12 through current versions.
- Confirm the store listing, content rating, target audience and app access declarations match the app. Google Play approval depends on its review and cannot be guaranteed.

## High risk items requiring release decisions

- Google Play specifically flags apps that enable unauthorized local copies of copyrighted video or music. Review the YouTube and other platform download features with qualified counsel and rights holders before submission. A sentence telling users to respect copyright does not eliminate this risk.
- The app contains social-platform names and icons. Confirm rights and avoid any Play listing or in-app presentation that implies endorsement or affiliation.
- The app currently uses Google test ad unit IDs. Set production IDs and a compliant consent flow before monetized release. Non-personalized requests alone do not settle every regional consent requirement.
- Privacy policy server-log retention is currently described as uncertain. Confirm Railway logging and retention, then publish exact periods and deletion/contact procedures.
- The app's package identifier, app name, icons, feature screenshots, and store description need a final trademark and copyright review.
- The final signed release build and Play Console declarations need review. A debug merged manifest is useful evidence but is not the shipped AAB.
