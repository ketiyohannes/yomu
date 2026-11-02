# Yomu · 読む

Yomu is a private, Android-first comic library for browsing GetComics, downloading or importing CBZ/CBR files, grouping issues into series and reading lists, and reading offline. All library data and reading progress stay on the device.

## Repository layout

This is an npm workspaces monorepo:

| Path | Package | Contents |
| --- | --- | --- |
| `apps/mobile` | `@yomu/mobile` | Expo / React Native Android app (routes in `app/`, Android project, `yomu-native` module) |
| `apps/desktop` | `@yomu/desktop` | Electron desktop app (main process, preload bridge, React renderer) |
| `packages/core` | `@yomu/core` | Shared, platform-neutral code: domain models and grouping, the GetComics source and parser, the color palette, and DM Sans fonts |

Run everything from the repository root:

```sh
npm ci                  # installs all workspaces (.npmrc enables legacy peer deps)
npm run typecheck       # all workspaces
npm test                # all workspaces
npm run desktop         # Electron app with hot reload
npm run mobile          # Expo dev server
```

## Desktop app

The desktop app follows the native desktop study in `design/concepts/native.html` with the same palette as the phone app: a collapsible sidebar, Library, Search, and Downloads views, and a focused reader.

- Library: import CBZ/ZIP files (File › Import, ⌘O, or drag and drop), continue-reading card, All/Reading/Unread/Finished shelves, filter as you type, and a right-click menu (mark read, show in folder, remove).
- Search: latest GetComics releases and explicit search through the shared `@yomu/core` source, with a details panel. Direct downloads run in-app and finished CBZ/ZIP archives join the library; host links open in the browser.
- Reader: fit to screen or width, arrow keys/Space/Home/End, Esc to return, and the segmented page scrubber. Progress is saved per page.
- System, light, and dark appearance; ⌘1–3 switch views, ⌘F finds, ⌘B toggles the sidebar.

Comics are copied into the app data folder, pages are streamed from the archive through a `yomu://` protocol without extraction, and the library is a JSON file written atomically. CBR/RAR, PDF, and EPUB are not supported on desktop yet; downloaded RAR files are kept and can be shown in the folder.

```sh
npm run build:desktop     # bundles to apps/desktop/out
npm run package:desktop   # electron-builder installer in apps/desktop/release
```

If Electron starts as plain Node (`Cannot read properties of undefined` from `electron.protocol`), unset `ELECTRON_RUN_AS_NODE` in your shell.

## What is implemented

- Live GetComics browsing, publisher filters, paginated search, comic details, and download-link classification.
- Publication-run grouping in search using source-backed run identifiers, with bookmarked runs and automatic assignment of their downloaded issues.
- One-pass bookmarked-run discovery using GetComics' date-bounded post index, exact normalized titles, and stable reader run identifiers; similarly named relaunches and spin-offs are rejected.
- Android DownloadManager integration for background transfers, notifications, cancellation, retry, and launch-time reconciliation.
- Read-while-downloading for direct CBZ links: Yomu fetches the ZIP directory and requested image pages with HTTP byte ranges while the complete archive downloads in the background.
- A shared download record for Read now and offline downloads; the reader moves to the saved archive at the same page when the background transfer finishes.
- CBZ/ZIP, CBR/RAR4/RAR5, 7z, EPUB, PDF, image-file, and image-folder inspection and extraction in a local Android module, with password-aware RAR handling plus path traversal, page-count, and extraction-size guards.
- Device-only SQLite library with versioned migration, reading progress, download jobs, series, grouping suggestions, and ordered reading lists.
- Confirmation-based series grouping, batch assignment, persistent corrections, editable series covers, and safe ungrouping/deletion.
- Custom reading lists with shared comic files/progress and drag-to-reorder reading order.
- Full-screen reader with pinch/double-tap zoom, page jump, hidden controls, automatic progress, saved vertical-scroll mode with edge-to-edge pages, and optional panel-by-panel reading.
- Cover-led issue cards in Discover and Library, saved local library thumbnails, a Continue reading shelf, and reusable extracted-page caches.
- Instrument × Archive mobile design: pale paper/olive light mode, deep olive dark mode, orange actions, compact DM Sans typography, circular header tools, and outline tab navigation. System/light/dark selection is preserved.
- Adaptive three-column phone cover grids (fewer columns with larger text), pinned search, and segmented download/reading progress. Drag the reader progress bar or use its accessibility actions to jump pages.

## Run locally

Use Node.js 22.12 or newer and JDK 17. Install dependencies from the repository root with `npm ci`. Run the Expo commands below from `apps/mobile`.

The archive and Android download services require a development build rather than Expo Go:

```sh
npx expo prebuild --clean --platform android
npx expo run:android
```

Build a standalone local APK after prebuild:

```sh
npm run build:apk
```

The generated APK is `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`. The checked-in Android release configuration uses the local debug signing key for personal installation; use an EAS or private production keystore before distributing an update publicly.

For an internal APK with EAS:

```sh
npx eas build --platform android --profile preview
```

Run the checks:

```sh
npm run typecheck
npm test # Node 22.13+ (SQLite regression tests)
```

## Install a local build

After running `npm run build:apk`, install the generated APK from the device file browser or with Android Platform Tools:

```sh
adb install -r apps/mobile/android/app/build/outputs/apk/release/app-release.apk
```

## Architecture

The mobile routes live in `apps/mobile/app/`. Typed download, archive, and library contracts live in `apps/mobile/src/services/contracts.ts`. Domain models, grouping, and the GetComics source and parser are shared from `packages/core`. SQLite persistence is in `apps/mobile/src/data` and the Android bridge in `apps/mobile/modules/yomu-native`.

Downloads accept any file format over HTTP(S). Host attachments go through Yomu’s DownloadManager queue without an extension whitelist. Unsupported or protected files remain saved and show “Downloaded” with reader availability separately; “Try opening saved file” retries preparation without transferring the file again. Ordinary HTML landing/verification pages still open in the host browser. Browser-only blob URLs require browser download and import.

GetComics is an HTML source rather than a stable API. Parser fixtures protect the known markup, and the app reports source failures separately from empty searches. Yomu checks direct links before sending them to Android DownloadManager. If Cloudflare marks a 403 as a browser challenge, Yomu offers an in-app host-verification page. After the user completes it, Yomu retries with the WebView's host cookies and user agent for the probe, background transfer, and page requests. This is experimental until verified on a phone; embedded browser challenges and clearance may still fail. The alternative is another copy, or a browser download followed by import. Other server-side 403 responses remain errors.

Read now works for standard CBZ/ZIP files on direct hosts that support HTTP byte ranges. It fetches the current page and a small look-ahead cache, verifies each page against the archive CRC, and saves the full archive through the same download job shown in Downloads. When that job finishes, the reader switches to local pages at the current page. Reopening the issue uses its saved archive and extracted-page cache. CBR/RAR, ZIP64, encrypted, multipart, or non-range downloads continue through the normal full-download path. Password-protected RAR files prompt for their password, and multipart RAR volumes can be imported together from the Android document picker. The Wi-Fi-only preference applies to both page fetching and the background archive download.

Yomu does not infer that a run is complete. Publication year can inform a suggestion but never assigns a comic without confirmation. User-confirmed grouping remains authoritative.

## Mobile design release · 0.1.2

The orange mobile concept is implemented in the Android app. Import files or image folders with the header plus key; settings uses the adjacent circular key. The reader starts with controls hidden; tap once to reveal page controls and the segmented scrubber. Reader options and Settings can switch between page-by-page, vertical scrolling, and panel-by-panel reading; vertical pages preserve their image ratio and touch with no gutters. Panel mode detects separated comic boxes on-device, advances one crop at a time, and falls back to the full page when boundaries are ambiguous. Search GetComics still submits explicitly, while library search filters as you type. Download, grouping, sharing, and archive behavior are retained.

Build the same ARM64 release used for personal phone testing (with Android SDK and JDK 17 configured):

```sh
cd apps/mobile/android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a -Pexpo.useLegacyPackaging=true
```

The release APK includes its JavaScript bundle and runs without Metro. It retains the existing personal signing key for installation over the previous release. UI changes were typechecked and the regression suite passed; physical-device visual and gesture testing still needs a connected phone.
