# Yomu · 読む

Yomu is a private, Android-first comic library for browsing GetComics, downloading or importing CBZ/CBR files, grouping issues into series and reading lists, and reading offline. All library data and reading progress stay on the device.

## What is implemented

- Live GetComics browsing, publisher filters, paginated search, comic details, and download-link classification.
- Android DownloadManager integration for background transfers, notifications, cancellation, retry, and launch-time reconciliation.
- CBZ/ZIP and CBR/RAR inspection and extraction in a local Android module, with path traversal, page-count, and extraction-size guards.
- Device-only SQLite library with versioned migration, reading progress, download jobs, series, grouping suggestions, and ordered reading lists.
- Confirmation-based series grouping, batch assignment, persistent corrections, editable series covers, and safe ungrouping/deletion.
- Custom reading lists with shared comic files/progress and drag-to-reorder reading order.
- Full-screen paged reader with pinch/double-tap zoom, page jump, hidden controls, and automatic progress.
- Warm ivory and muted charcoal themes with system/light/dark selection and a restrained Japanese reading-room design.

## Run locally

Use Node.js 20 or newer and JDK 17. Install dependencies from the lockfile:

```sh
npm ci --legacy-peer-deps
```

The archive and Android download services require a development build rather than Expo Go:

```sh
npx expo prebuild --clean --platform android
npx expo run:android
```

Build a standalone local APK after prebuild:

```sh
npm run build:apk
```

The generated APK is `android/app/build/outputs/apk/release/app-release.apk`. The checked-in Android release configuration uses the local debug signing key for personal installation; use an EAS or private production keystore before distributing an update publicly.

For an internal APK with EAS:

```sh
npx eas build --platform android --profile preview
```

Run the checks:

```sh
npm run typecheck
npm test
```

## Install this build

The ready-to-install universal APK is [Yomu-0.1.0.apk](./Yomu-0.1.0.apk). It supports Android 7.0 (API 24) and newer and includes arm64, 32-bit ARM, x86, and x86_64 native libraries.

Install it from the device file browser, or with Android Platform Tools:

```sh
adb install -r Yomu-0.1.0.apk
```

Verify the download with [Yomu-0.1.0.apk.sha256](./Yomu-0.1.0.apk.sha256).

## Architecture

The app routes live in `app/`. Typed source, download, archive, and library contracts live in `src/services/contracts.ts`. GetComics parsing is isolated in `src/services/getComics`, SQLite persistence in `src/data`, and the Android bridge in `modules/yomu-native`.

GetComics is an HTML source rather than a stable API. Parser fixtures protect the known markup, and the app reports source failures separately from empty searches. Direct GetComics redirects use Android DownloadManager; hosts that require an interactive flow open in the browser and can be imported afterward.

Yomu does not infer that a run is complete. Publication year can inform a suggestion but never assigns a comic without confirmation. User-confirmed grouping remains authoritative.
