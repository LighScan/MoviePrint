# Electron removal audit — 2026-12-28

Target branch: `macos-native-arm64`

## Decision

The product target is a native Apple Silicon macOS application with no Electron runtime and no Rosetta 2 dependency. Keep the existing React renderer, component tree, CSS, fonts, icons, labels, and interaction model as the visual baseline. Swift/AppKit owns macOS integration; WKWebView hosts the existing renderer.

A JavaScript-to-Swift interface is still required for native macOS services. The goal is not to eliminate that interface, but to keep it small, typed, versioned, and limited to operations that genuinely require native access. Electron and its IPC model must not remain in the shipped app.

## Source audit

The current branch is a hybrid migration state, not yet a complete Electron removal:

- The original renderer remains React 16.12 and the root package still declares Electron 7.1.11 and electron-builder.
- The current native build uses a browser-targeted renderer bundle and a Swift/AppKit + WKWebView host. The native package workflow installs JavaScript dependencies with scripts disabled and packages the Swift host, not Electron.
- The legacy Electron implementation remains in source as a fallback/reference. This is useful during migration but must be removed from the final native-only product once parity gates pass.
- A source scan found Electron/IPC dependencies in `app/main.dev.js`, `app/worker_opencv.js`, `app/worker_database.js`, `app/containers/App.js`, `app/worker_printPDF.html`, and `app/webViewPreload.js`.
- Legacy worker responsibilities include video decoding/analysis, IndexedDB image-cache orchestration, SQLite scan data, face analysis, and print/PDF.
- The existing Electron main process contains 22 named lifecycle, file, inter-window, and print IPC channels. The OpenCV worker and database worker also retain legacy IPC channel handlers. These are not safe to delete until each consumer has a verified native replacement.
- The Swift host currently implements 32 named bridge request handlers, mirrored by the runtime adapter. This is a bounded service interface, but the codebase also contains a second JS native bridge wrapper; its usage must be verified before consolidation.
- The current native runtime adapter explicitly rejects legacy IPC channels that have not been ported. This is preferable to silently pretending that unsupported features work.

## Feature and compatibility gates

The following are release blockers, not optional enhancements:

1. Import one or many videos, drag/drop, replacement of missing media, metadata, poster frames, and supported file formats.
2. Video playback, scrubbing, exact frame selection, transforms, thumbnail capture, caching, and recapture.
3. Both original shot-detection algorithms, fade In/Out detection, progress, cancellation, incremental scene queues, scene grid, and timeline.
4. Full face pipeline: detection models, landmarks, age/gender fields, descriptors, face IDs, grouping, filtering, and face-based sheets.
5. Every grid/layout/editing operation, including add/move/hide/sort, In/Out, undo/redo, batch MoviePrint creation, and settings.
6. Individual thumbnail export, JPG/PNG MoviePrint export, dimensions, naming templates, overwrite behaviour, embedded PNG metadata, import/re-edit round-trip, and batch completion.
7. PDF/print, app menus, preferences, shortcuts, update checking, contact-us action, Finder integration, logging, and recovery/error handling.
8. Existing SQLite and Redux state compatibility, IndexedDB/cache handling, file permissions, restart/reopen, and missing-source recovery.
9. Offline/local processing and arm64-only executable with no Electron or Intel runtime dependency.

## Visual baseline

The owner-provided `Archief.zip` contains ten application-state screenshots and one exported MoviePrint image. Their states and visual requirements are documented in:

- `docs/REFERENCE_SCREENSHOTS.md`
- `docs/UI_VISUAL_PRESERVATION.md`

The React UI must remain the source of truth. Compare the native build against those references at the same logical window size and display scale. Compare the exported image separately. Only unavoidable macOS-owned chrome may be excluded from screenshot comparisons.

## Known parity risks requiring work

- Some legacy App.js and worker paths still call Electron IPC directly.
- The native MediaEngine uses AVFoundation. It must be compared against the original OpenCV implementation for frame indices, codec/variable-frame-rate handling, image pixels, transforms, fade points, scene boundaries, colours, progress, and cancellation.
- The face-api.js model-loading and full face-result parity must be verified inside the packaged WKWebView.
- IndexedDB frame-cache behaviour must be reconciled with WKWebView's separate browser data store. Existing SQLite and Redux data must be preserved; no reset or destructive migration is acceptable.
- PDF/print and less-common import/export modes remain unverified.
- Existing native contact-sheet export fixes and Desktop diagnostic logging are not proof of end-to-end feature parity.

## Removal policy

Do not remove Electron packages, workers, IPC code, OpenCV bindings, or legacy persistence code until:

- each feature has a mapped native implementation;
- all legacy event/payload contracts have either been preserved or deliberately replaced with tested equivalents;
- automated tests pass;
- the native app has passed live macOS end-to-end tests using representative videos and copies of existing user data;
- visual comparisons and export-output comparisons pass.

After those gates pass, remove Electron dependencies, main-process/preload code, legacy worker windows, Electron-specific packaging, and obsolete native addons in one deliberate cleanup pass. Then run a repository-wide scan to prove the shipped app and build pipeline no longer contain Electron or Rosetta dependencies.


## Detailed legacy IPC inventory (source scan)

The current Electron main process contains these 22 named channels. The worker channel groups below are additional renderer/worker contracts, not interchangeable with native bridge methods.

### Main-process channels

- `reset-application`
- `soft-reset-application`
- `reload-application`
- `reload-workerWindow`
- `reload-opencvWorkerWindow`
- `reload-databaseWorkerWindow`
- `send-save-json-to-file`
- `send-save-file`
- `send-save-file-error`
- `open-file-explorer`
- `message-from-mainWindow-to-workerWindow`
- `message-from-workerWindow-to-mainWindow`
- `message-from-workerWindow-to-workerWindow`
- `message-from-mainWindow-to-opencvWorkerWindow`
- `message-from-databaseWorkerWindow-to-opencvWorkerWindow`
- `message-from-mainWindow-to-databaseWorkerWindow`
- `message-from-opencvWorkerWindow-to-mainWindow`
- `message-from-opencvWorkerWindow-to-databaseWorkerWindow`
- `message-from-databaseWorkerWindow-to-mainWindow`
- `message-from-mainWindow-to-mainWindow`
- `printPDF`
- `readyToPrintPDF`

### OpenCV worker inbound channels

- `cancelFileScan`
- `recapture-frames`
- `send-get-file-details`
- `send-get-poster-frame`
- `send-get-in-and-outpoint`
- `send-get-file-scan`
- `clear-sceneQueue`
- `get-some-scenes-from-sceneQueue`
- `get-some-images-from-imageQueue`

### Database worker inbound channels

- `send-base64-frame`
- `update-base64-frame`
- `get-arrayOfObjectUrls`
- `get-some-objectUrls-from-objectUrlQueue`
- `start-setIntervalForImages-for-imageQueue`
- `receive-some-images-from-imageQueue`
- `send-find-face`

### Main renderer event names

The main React application listens for progress, file detail, poster frame, In/Out point, scene scan, thumbnail-cache, face-analysis, save completion/error, zoom, and worker lifecycle events. The current native event bridge must preserve payload shapes and event ordering for all these operations.

### Current implementation conclusion

The native bridge does not yet replace this entire IPC contract. Do not remove the Electron workers or their handlers until the corresponding native operations and UI event contracts are implemented and covered by tests. A method existing in Swift is not proof of parity: verify the caller, payload, result, cancellation behaviour, and persisted side effects.


## Progress update — renderer and native-host simplification

- The native renderer now compiles for Safari 17, matching the WKWebView bundled with the supported macOS 14 baseline. The legacy Electron renderer target is retained only until the final Electron-source cleanup.
- Renderer-originated events now use a local asynchronous JavaScript event bus. They no longer travel JavaScript → Swift → JavaScript. Native-originated events continue to use the Swift bridge.
- The unused duplicate `nativeBridge.js` wrapper and its tests have been removed. The runtime adapter and Swift host now have an exact request-method contract test; the obsolete `app.emitEvent` round-trip handler has been removed.
- Finder drag-and-drop is now handled by a native WKWebView subclass. It creates the same file descriptors as the native open panel and feeds the existing React dropzone, including drag-enter/leave feedback. The existing React UI and `onDrop` flow are reused.
- The native macOS menus now include Undo/Redo, View zoom/full-screen/reload/reset, Help links, and the original single-window structure. Reset preserves the SQLite database file and clears the same Redux/frame-scan and WebKit website data used by the app's recovery path.
- A real-video Swift integration test now checks metadata, JPEG frame extraction, and scene-scan cancellation using the repository fixture. The test intentionally cancels after the first progress callback to keep CI bounded.

These changes are implemented but still require a successful latest end-to-end native package run and live macOS application testing. They are not yet a claim of full feature parity.


## Additional parity blocker — legacy video container and codec coverage

The original native picker explicitly accepts `.divx`, `.mkv`, `.ogg`, and `.vob` in addition to the common QuickTime/MP4 formats. The current Swift media engine relies on AVFoundation only. Apple's AVFoundation overview specifically documents QuickTime and MPEG-4 playback; Apple's Final Cut Pro documentation also describes third-party media extensions for formats not natively supported by Apple's media stack.

Therefore, the current AVFoundation-only implementation cannot yet claim parity for every format accepted by the original application. A file-picker acceptance is not proof that the media can actually be decoded.

**Required before release:** add a bundled, Apple-Silicon FFmpeg fallback for formats/codecs AVFoundation cannot decode, with a static LGPL-only build, pinned source/version, checksum and bundled license notices. Preserve the existing AVFoundation path for formats it handles natively. Add real-media integration fixtures for MKV, OGG, VOB and DivX, and verify import, frame extraction, scene scanning, playback and export. Do not silently drop these formats or claim full parity until those tests pass.


## Dependency cleanup pass — 2026-12-28

The native build manifests and renderer boundary are cleaned independently of the unverified legacy worker source:

- The root and app manifests no longer declare Electron, electron-builder, electron-rebuild, Spectron, Electron logging, or Electron startup scripts.
- The root lockfile has been regenerated from the retained manifest dependency graph. The only Electron-named package that may remain is `electron-to-chromium`, a browser compatibility data package, not the Electron runtime.
- The app-only package set retains browser-side `face-api.js` and the bundled font packages. Electron-only `opencv4nodejs`, `better-sqlite3`, and `@tensorflow/tfjs-node` are removed; the native Swift host owns video decoding, scan data and SQLite operations.
- Deprecated `node-sass` is replaced by Dart Sass and a loader compatible with the existing Webpack 4 build. The renderer is compiled for Safari 17 (the WKWebView baseline), not Electron.
- The runtime adapter and logger contain only the native bridge/browser fallback. The obsolete Electron main/preload and packaging configuration files are removed from the native branch. Historical media/database worker source is retained temporarily as reference until the complete feature-parity gate is closed; it is not included in the native renderer entry or packaged app.
- CI verifies manifests, lockfiles and the generated renderer for forbidden Electron/runtime references before packaging.

This cleanup is not itself proof of complete feature parity. The native app still requires a successful fresh build and end-to-end testing on Apple Silicon.


## Active renderer fallback removal — 2026-12-28

A second pass removed Electron fallbacks from modules that are actually imported by the native React renderer: Redux settings persistence, application path constants, thumbnail actions, contact-sheet export, individual-frame export, shared file helpers and the React error boundary. These now use the native SQLite, media, file, logging and reset APIs. The one-frame add-thumb action now uses the same native thumbnail pipeline as bulk captures.

The generated-renderer audit also rejects synchronous Electron-style filesystem access. Remaining Electron code is confined to the archived source for the old, unbundled worker implementation while feature parity is being audited; it is not part of the native renderer entry point.


## Final legacy worker retirement — 2026-12-28

The old worker-only Electron files are now removed from the native branch: the former renderer worker entry points, database/OpenCV workers, legacy worker root, Electron-only face-detection loader, main-process helpers, and Node SQLite helper. The hidden export renderer receives export data as component props, captures frames through the Swift media engine, and saves through the native file service.

The native packaging job now waits for the Apple Silicon core/FFmpeg test job as well as both renderer validation jobs.
