# SnapTube mobile design guide

Use this guide when building or updating any screen in `mobile/src/`. Measurements are React Native density-independent points. The app uses a dark interface with a small yellow accent. A new screen should reuse the values and components below so its layout feels related to Home, Downloads, Settings, and the format sheet.

This document defines the intended shared style. The main Home, Downloads, Music, Settings, navigation, and bottom sheet surfaces now consume shared design values. Older component-specific details may still contain local values. Match this guide when updating them.

## Colors

| Role                | Value                    | Use                                                          |
| ------------------- | ------------------------ | ------------------------------------------------------------ |
| Main canvas         | `#000000`                | Screen background and navigation base                        |
| Home content canvas | `#000000`                | Home's content area                                          |
| Card                | `#0A0A0A`                | Grouped content                                              |
| Raised surface      | `#111111`                | Menus, Downloads cards, Home Activity cards, and Home search |
| Input               | `#191919`                | Other input surfaces                                         |
| Sheet surface       | `#111111`                | Bottom sheets and format picker footer; matches Home search  |
| Primary text        | `#FFFFFF`                | Titles and main actions                                      |
| Secondary text      | `#8E8E93`                | Metadata and hints                                           |
| Muted text          | `#636366`                | Disabled or low-priority text                                |
| Brand accent        | `#FFC107`                | Selected state, focus, and key icons                         |
| Brand text          | `#000000`                | Text placed on yellow                                        |
| Danger              | `#FF453A`                | Destructive actions                                          |
| Hairline            | `rgba(255,255,255,0.10)` | Dividers                                                     |
| Glass overlay       | `rgba(0,0,0,0.88)`       | Black blur tint on navigation and headers                    |
| Modal dim           | `rgba(0,0,0,0.62)`       | Area behind a bottom sheet                                   |

Use `src/theme/colors.ts` for brand and semantic colors and `src/theme/design.ts` for shared layout, type, shape, and surface values. The format sheet's main Download button is white with black text. Its footer uses the shared sheet surface.

## Spacing and layout

Build layouts on a 4-point scale. Use 4 for icon alignment, 8 for tight spacing, 12 for related controls, 16 for standard gaps, 20 or 24 for section separation, and 32 for major breaks. Keep the same spacing values on both axes.

| Element                               | Measurement                             |
| ------------------------------------- | --------------------------------------- |
| Screen horizontal inset               | 16                                      |
| Sheet horizontal inset                | 20                                      |
| List row horizontal inset             | 16                                      |
| Card inner padding                    | 12–16                                   |
| Space between list thumbnail and text | 12–13                                   |
| Space between sections                | 20–24                                   |
| Search field height                   | 44 minimum                              |
| Icon touch area                       | 44 minimum                              |
| Main button height                    | 50                                      |
| Download button bottom spacing        | Safe-area inset, at least 16, plus 20   |
| Navbar content height                 | 46, plus safe-area bottom inset         |
| Bottom sheet maximum height           | 88% of screen unless content needs less |

Respect `useSafeAreaInsets()` at the top and bottom. Allow scroll content to pass behind fixed glass headers and navigation bars. Add enough scroll padding so the last interactive row can still be reached.

## Typography

| Role               | Size  | Weight  | Color                      |
| ------------------ | ----- | ------- | -------------------------- |
| Home wordmark      | 38    | 800     | Accent                     |
| Screen title       | 19    | 700     | Primary                    |
| Sheet title        | 18    | 700     | Primary                    |
| Section title      | 16    | 700     | Primary                    |
| Row title          | 15–16 | 500–600 | Primary                    |
| Body and button    | 16    | 500–700 | Primary or button-specific |
| Metadata and hints | 12–14 | 400–500 | Secondary                  |

Use at most two lines for media titles and one line for compact metadata. Preserve the system font. Check text wrapping with large font settings and long titles.

## Shape and surfaces

Use pill corners for search fields and main actions. The format sheet has 24-point top corners and no visible outer border. Use 10–14-point corners on menus, thumbnails, and regular cards. Avoid stacking two outlines around a single input. Dividers use a hairline and the shared hairline color.

The bottom sheet surface is `#111111`, matching the Home search field. Its contents stay sharp. The Downloads file actions sheet uses a translucent `rgba(17, 17, 17, 0.78)` glass surface with monochrome action icons; its Delete action stays red. `SheetBlurBackdrop` blurs and dims the app behind the sheet. The header and navbar use `NavbarGlass` with a dark blur tint. Android native blur requires a build containing `expo-blur`. The components provide a dark fallback when native blur is unavailable.

## Components and interactions

- Use ExpoKit `Button`, `Card`, and `SearchBar` where they fit the layout. Wrap screens in the existing `KitProvider`.
- Keep primary Download actions easy to find. The format sheet's white Download button is the primary action on that sheet.
- Keep link analysis and fallback extraction loading inside the format sheet; do not open a second loading popup.
- Use the ExpoKit `Spinner` loading card in the format sheet while analyzing a link.
- Use yellow for selected radio controls and active focus states.
- Make icon-only buttons at least 44 × 44 with an accessibility label.
- Keep filter menus anchored to their trigger. Dismiss them on selection or an outside tap.
- Confirm permanent deletion. Show a clear disabled state when no items are selected.
- Show loading, empty, success, and error states within the same dark color system.
- Show a centered dark Download started dialog as soon as a download begins. Not now dismisses it; View opens Downloads.
- Show active downloads only in Downloads, in a raised card with a two-line title, visible progress bar and percentage, concise status, and one Cancel action. Refresh the saved-file list when a download finishes.
- Keep the first-run permission dialog on a black card with charcoal permission rows, yellow icons and Continue action, and a muted secondary action.
- Do not use sample media as a substitute for an empty state.

## Screen patterns

Home uses a dark hero, one rounded search field, and the persistent bottom navbar. Below the hero, Activity appears only when real downloads exist. It shows the most recent download first; tapping the heading expands up to three recent downloads. Use a single card when there is only one download and a compact stack when there are more. Tapping a card opens Downloads. Downloads uses a fixed glass header with title, filter and delete controls, plus a visible search field. Its media list scrolls behind the header and navbar. The format picker uses the black sheet, a clear format selection, and the white Download button. Settings should use the same canvas, text roles, insets, row heights, and glass navigation treatment.

For each new screen, check a narrow phone, a larger phone, Android and iOS safe areas, keyboard open and closed, empty and populated content, long titles, and a bottom sheet over scrolling content. Run `npx tsc --noEmit` and `npx expo lint` before considering the screen complete.
