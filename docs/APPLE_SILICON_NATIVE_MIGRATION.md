# Apple Silicon / native macOS migration

**Status:** Native host, media bridge, movie replacement, face-analysis path and PNG/JPEG export are partially integrated; release parity and macOS runtime validation remain in progress  
**Date:** 2026-12-28  
**Target branch:** `macos-native-arm64`

## Goals and non-negotiable constraints

1. Ship only for Apple Silicon (`arm64`). Do not build Intel (`x86_64`) or Universal binaries.
2. Support recent Apple hardware and recent macOS releases. The initial deployment target is macOS 14 (Sonoma) or newer; validate this against the selected SDK and supported hardware before release.
3. Preserve every existing user-visible MoviePrint capability and its saved data.
4. Preserve the current interface's appearance and interactions as closely as possible. The existing React components, CSS, icons, fonts, layout, labels, keyboard interactions, drag-and-drop behaviour, and workflows are the visual/behavioural reference. Do not redesign them as part of the platform migration.
5. Do not remove the legacy implementation until a replacement has passed feature-parity and data-compatibility tests.
6. Keep the application local-first. Video processing and face analysis remain on-device; do not introduce a cloud processing dependency.

## Architecture decision

Use a **native Swift macOS application host**, retain the current React renderer as the initial UI, and move platform/media services behind a versioned native bridge.

- **Swift + AppKit / SwiftUI:** owns the app lifecycle, native window, menu bar, document/file access, permissions, native dialogs, logging, preferences, and application packaging.
- **WebKit (`WKWebView`):** hosts the existing React UI. Reuse the current React components and styles rather than reimplementing the interface in SwiftUI in the first migration. This gives the best chance of maintaining visual parity while replacing Electron's bundled Chromium runtime with the macOS WebKit framework.
- **JavaScript bridge:** a small, explicit, versioned API exposed by Swift through `WKScriptMessageHandler` and asynchronous JavaScript replies. Replace Electron-only APIs behind an adapter; application components should not directly depend on Electron.
- **Native media engine:** keep proven C/C++ libraries where they provide valuable parity, initially OpenCV and FFmpeg. Build and link them for arm64 only. Expose a stable C ABI / Objective-C++ facade to Swift rather than exposing C++ implementation details to JavaScript.
- **Native image / ML services:** the current native path keeps MoviePrint's bundled face-api.js models inside the React renderer and supplies frames from AVFoundation. It persists the original 128-value face descriptors and age/gender fields through the native SQLite bridge. Any later Vision/Core ML replacement must demonstrate equivalent results before it replaces this path.
- **Persistence:** retain SQLite and IndexedDB data compatibility during the transition. Add explicit schema/data migrations and test existing user databases; never reset or delete existing data as part of an upgrade.

### Why keep the React renderer initially?

MoviePrint's interface is a substantial part of the product. It includes a custom thumbnail grid, scene/timeline views, scrubbing, editing controls, settings, menus, and interaction patterns. Rewriting all of this at the same time as replacing the runtime and media engine multiplies risk.

Keeping the React renderer inside WKWebView is an intentional compatibility measure, not a commitment to keep Electron. It avoids an unnecessary visual redesign and provides a stable intermediate step. Native Swift views may be introduced later only where they materially improve macOS integration and can be proven visually equivalent.

The detailed media-service and worker-compatibility requirements are tracked in [NATIVE_MEDIA_ENGINE_CONTRACT.md](NATIVE_MEDIA_ENGINE_CONTRACT.md). That contract records the existing frame, thumbnail, scene, fade-detection, face-analysis, cache and event semantics that must survive the native replacement.

## Existing system and migration boundaries

The current repository documents these application processes:

- Main application / React renderer.
- General rendering/printing worker.
- OpenCV worker for media metadata, frame capture, transforms, shot detection and face-analysis orchestration.
- Database worker for IndexedDB blobs/object URLs and SQLite operations.
- PDF-printing view/worker.

The current data model includes movie metadata, frame caches, sheets, thumbnails, scene ranges, timeline data, face boxes, face descriptors, face IDs and face-group assignments. The native migration must preserve those concepts and compatible stored values.

Electron-dependent behaviour is currently spread through the application (including use of `ipcRenderer`, `electron.remote`, app paths, dialogs, shell actions and multiple hidden BrowserWindows). First inventory and map every dependency to a native bridge method. Do not remove Electron packages/configuration until all call sites have moved and tests pass.

## Feature-parity acceptance checklist

The following are release blockers if absent or materially changed:

- [ ] Import one or many video files through drag-and-drop and native file selection.
- [ ] Read and display file metadata (duration/frame count, dimensions, frame rate, codec, aspect ratio).
- [ ] Generate, cache, load, and recapture thumbnails; preserve empty-frame handling.
- [ ] Custom grid dimensions, spacing, margins, labels, colours, frame-specific and file-specific settings.
- [ ] Select/scrub individual frames and adjust playback/frame position.
- [ ] Set and edit In/Out points.
- [ ] Insert, move, hide/show, sort, filter, undo and redo thumbnails.
- [ ] Crop, rotate, resize, and aspect-ratio transforms.
- [ ] Save an individual thumbnail and save/export a complete MoviePrint.
- [ ] Preserve PNG metadata/embedded MoviePrint data and re-editability.
- [ ] Batch-create MoviePrints for multiple videos.
- [ ] Shot detection using the existing supported methods and configurable thresholds.
- [ ] Scene grid and timeline view, including duration-proportional scene widths.
- [ ] Face detection, landmarks, age/gender fields, descriptors, face identity/grouping and face-based sheets.
- [ ] Database persistence, migrations, caching, reset/soft-reset behaviour and recovery of existing user data.
- [ ] PDF/print workflow, application menus, preferences/settings, logging and error reporting.
- [ ] Existing keyboard shortcuts and macOS window/menu behaviour.
- [ ] Offline/local processing; no new telemetry or cloud dependency.

## Existing user data and application identity

- Preserve the existing macOS bundle identifier `org.movieprint.movieprint`; changing it can affect app identity, update behaviour and macOS privacy permissions.
- The native host must continue to use the legacy Electron product's Application Support directory, `~/Library/Application Support/MoviePrint_v004`, for the existing `moviePrint_frames.db` SQLite database. The native bridge exposes this directory explicitly.
- Do not create a new empty database and silently leave the old one unused. Before release, detect the existing database, back it up, open it in place where safe, and run migrations transactionally.
- WKWebView has a different browser data store from Electron's Chromium profile. IndexedDB frame blobs/object URLs therefore cannot be assumed to appear automatically in the new host. Inventory the old Electron Chromium cache location and either migrate compatible IndexedDB data or rebuild only regenerable frame-cache entries from source videos after confirming the SQLite metadata and user-created MoviePrint state remain intact.
- Preserve the existing Redux state and SQLite schema/version. Any necessary storage conversion must be tested with copies of real, non-empty user data before it is attempted on a user's live profile.

## Migration stages

### Stage 0 — Baseline and inventory

- Freeze the default branch; perform work on `macos-native-arm64`.
- Capture reference screenshots for every major screen/state and record key dimensions, fonts, colours, spacing and interactions.
- Inventory every Electron API, IPC channel, worker message, native module, file path, and persisted data shape.
- Establish reproducible sample-video tests and database migration fixtures.
- Record baseline outputs for thumbnails, transforms, shot boundaries and face analysis.

### Stage 1 — Native host and UI parity

- Add a Swift macOS app target using WKWebView.
- Load a packaged copy of the current React renderer and local assets.
- Match the existing window size, background, menu, keyboard shortcuts, drag/drop, dialogs and file access.
- Add a versioned JavaScript-to-Swift bridge and a mock bridge for browser-based UI tests.
- Integrate the shared runtime adapter into selected React operations while preserving the original components and CSS.
- Do not restyle/rewrite React components in this stage.

### Stage 2 — Replace Electron services

- Move file selection, file permissions/security-scoped access, save panels, application paths, shell/open actions, logging, lifecycle and menus to Swift. Native bridges now cover movie selection and replacement, MoviePrint PNG/JSON file reading, source-file metadata, export directory, text export and image-file writing.
- Replace Electron IPC with bridge commands/events while retaining current application-level message semantics during transition. The MoviePrint import parser accepts native PNG tEXt metadata and JSON text; the post-import media metadata and poster capture now use the native AVFoundation path.
- Replace hidden Electron BrowserWindows with controlled native services/work queues; preserve progress, cancellation and ordering.
- Keep the existing React state and view behaviour until parity is established.

### Stage 3 — Native media and machine-learning engine

- Build FFmpeg/OpenCV for arm64 and expose the existing operations through a native API.
- Migrate frame capture, transforms, image encoding, fade detection and shot detection through AVFoundation/Swift services. The browser renderer and native media capture are connected, but decoder/scene output parity still requires representative real-video comparisons.
- The existing face-api.js models are loaded from the packaged weights directory in the native renderer. Face analysis consumes AVFoundation JPEG frames, stores the original age/gender/box/128-value descriptor schema in SQLite, and uses the existing identity matcher for face-occurrence sheets. Packaged model loading and results still require live WKWebView verification.
- Existing React canvas rendering now exports PNG/JPEG MoviePrints through the Swift file writer and can capture individual frames through AVFoundation. Batch export, embedded metadata re-import and output fidelity still require end-to-end testing; PDF/print remains unported.
- Retain the SQLite schema and IndexedDB cache compatibility.

### Stage 4 — Packaging, validation and Intel removal

- Package and ad-hoc sign only arm64 macOS builds. CI now assembles a local `.app` bundle and publishes a ZIP artifact for manual testing; Developer ID signing and notarization remain release requirements.
- Remove Windows/Linux packaging, Intel-specific code paths, x86_64 targets, Rosetta assumptions and Intel Homebrew paths after they are no longer referenced.
- Run automated builds/tests on Apple Silicon macOS runners.
- Inspect built app and every bundled native binary to confirm arm64-only architectures.
- Test installation, first launch, upgrades with existing user data, notarization and clean-machine behaviour.

## Test and release gates

A successful compile is not sufficient. A release candidate must pass:

1. Build on a real Apple Silicon macOS runner.
2. Architecture audit: executable, frameworks and native libraries contain arm64 only.
3. Launch the packaged app on a supported Apple Silicon Mac and verify first-run permissions, model loading and basic movie import/playback/export. CI packaging alone does not satisfy this manual gate.
4. Automated unit/integration tests and native bridge contract tests.
4. Screenshot/visual regression against the frozen UI baseline.
5. End-to-end tests for every feature in the checklist.
6. Existing-database upgrade tests, including non-empty frame/face scan tables.
7. Representative video regression tests for frame count, timestamps, thumbnail pixels, transforms, shot detection and face-analysis results.
8. Manual validation on supported recent Apple hardware and macOS versions.

## Working rules

- All work remains on `macos-native-arm64` until reviewed and verified.
- Keep changes small and staged; no mass dependency replacement without a concrete compatibility reason.
- Keep the current React UI and media behaviour as the reference implementation.
- Do not delete the old Electron path until its replacement has passed the acceptance gates.
- Do not claim ARM64 support is complete until an Apple Silicon build and binary architecture audit have succeeded.
- If exact parity cannot be demonstrated for a feature, keep the old implementation available during migration and report the gap rather than dropping the feature.
