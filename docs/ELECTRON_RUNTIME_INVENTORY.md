# Electron runtime and native-module inventory

This inventory is the migration boundary between the current Electron application and the Swift/WebKit host. Media decoding, frame analysis, live preview, thumbnail caching, shot detection and face analysis are now specified in [NATIVE_MEDIA_ENGINE_CONTRACT.md](NATIVE_MEDIA_ENGINE_CONTRACT.md). It is based on the checked-in source at the start of the `macos-native-arm64` migration.

The purpose is to make the migration explicit and prevent accidental loss of functionality. Existing components should move to a stable runtime service API in small groups; do not make a blanket text replacement of Electron APIs.

## Current process topology

The existing application launches four BrowserWindows:

| Electron window | Source / role | Native migration destination |
|---|---|---|
| Main window | `app/containers/App.js` + `app/index.js` | WKWebView UI |
| Worker window | `app/worker.js` + `app/containers/WorkerApp.js` | Swift export/render service or a WebKit offscreen document only if required |
| OpenCV worker | `app/worker_opencv.js` | Native MediaEngine service |
| Database worker | `app/worker_database.js` | Native persistence/cache service plus compatible JS cache adapter |

There is also a separate print-PDF HTML entry point. PDF/print behaviour must be retained and tested when its implementation is moved.

The main process currently relays messages between windows. This means the UI is coupled to a transport and process layout, not merely to a handful of Electron convenience functions.

## Main-process channels

The main process registers these IPC handlers in `app/main.dev.js`:

### Application lifecycle / window management

- `reset-application`
- `soft-reset-application`
- `reload-application`
- `reload-workerWindow`
- `reload-opencvWorkerWindow`
- `reload-databaseWorkerWindow`

Native equivalent: reset and reload commands routed through an app lifecycle service, with native window management owned by Swift. Development-only worker reload commands should remain available in developer builds.

### File output and Finder integration

- `send-save-json-to-file`
- `send-save-file`
- `send-save-file-error`
- `open-file-explorer`

Native equivalent: atomic file writing, save panels / export-directory selection, error responses, and Finder reveal/open actions. The output path, PNG metadata, filenames, overwrite behaviour and success/error semantics must stay consistent.

### Inter-window message relay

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

These are transport envelopes carrying an application event name plus positional arguments. Preserve the application event names and payload shape at the JavaScript adapter boundary while replacing the window-to-window transport with typed native service requests/events. This keeps UI components from having to be rewritten all at once.

### Print path

- `printPDF` and `readyToPrintPDF` are present only in commented-out legacy code in the current main process. The print/PDF feature is nevertheless part of the application and must be traced through the actual print worker before its old implementation is removed.

## Main React screen

`app/containers/App.js` sends these transport messages:

- `reload-workerWindow`
- `message-from-mainWindow-to-opencvWorkerWindow`
- `message-from-mainWindow-to-databaseWorkerWindow`
- `message-from-mainWindow-to-workerWindow`
- `send-save-json-to-file`
- `open-file-explorer`

It receives these application events:

- `delete-all-tables`
- `progress`
- `progressMessage`
- `error-savingMoviePrint`
- `receive-get-file-details`
- `receive-get-poster-frame`
- `receive-get-in-and-outpoint`
- `failed-to-open-file`
- `update-objectUrl`
- `send-arrayOfObjectUrls`
- `start-requestIdleCallback-for-objectUrlQueue`
- `update-frameNumber-and-colorArray`
- `update-sort-order`
- `finished-getting-faces`
- `finished-getting-thumbs`
- `clearScenes`
- `received-get-file-scan`
- `receive-some-scenes-from-sceneQueue`
- `receive-find-face`
- `start-requestIdleCallback-for-sceneQueue`
- `received-saved-file`
- `received-saved-file-error`
- `send-zoom-level`

These events carry visible UI state changes, progress updates, frame data, scene data, face data and save results. The native bridge must preserve their order and payload contracts until the UI has been deliberately moved to typed service results.

## OpenCV worker

`app/worker_opencv.js` currently receives:

- `cancelFileScan`
- `recapture-frames`
- `send-get-file-details`
- `send-get-poster-frame`
- `send-get-in-and-outpoint`
- `send-get-file-scan`
- `clear-sceneQueue`
- `get-some-scenes-from-sceneQueue`
- `get-some-images-from-imageQueue`

It emits events through the main-window and database-worker relay envelopes.

Native MediaEngine operations must cover:
- Video metadata extraction and codec reporting.
- Poster-frame extraction.
- Frame-position seeking and frame decoding.
- Crop, rotation, resize and aspect-ratio transforms.
- JPEG/PNG encoding and thumbnail recapture.
- Shot detection using both existing mean and histogram modes.
- Scene/frame queues and incremental results.
- Cancellation and progress reporting.
- Face detection orchestration and face-scan persistence.

Do not replace an operation with a visually similar approximation. Keep frame indices, timestamp/seek behaviour, transforms and image encodings under regression tests.

## Database worker

`app/worker_database.js` currently receives:

- `send-base64-frame`
- `update-base64-frame`
- `get-arrayOfObjectUrls`
- `get-some-objectUrls-from-objectUrlQueue`
- `start-setIntervalForImages-for-imageQueue`
- `receive-some-images-from-imageQueue`
- `send-find-face`

It emits messages to the OpenCV worker and main window.

The existing persistence model uses IndexedDB for cached frame blobs/object URLs and SQLite via `better-sqlite3` for frame/shot/face scan metadata. Native persistence work must preserve cache IDs, file IDs, frame numbers, JPEG/PNG bytes and SQLite schema/version behaviour.

## Direct Electron and Node dependencies

The main React screen and helper modules use `electron.remote`, `ipcRenderer`, Node `fs`/`path`, Node `Buffer`, or direct native module imports. At minimum, the following known modules need isolation or migration:

| Existing module | Existing dependency / responsibility | Planned boundary |
|---|---|---|
| `app/containers/App.js` | IPC, Electron remote dialog/app/shell, SQLite, OpenCV | App events, file service, media service, persistence |
| `app/components/VideoPlayer.js` | Direct OpenCV video capture | Media preview service |
| `app/components/Scrub.js` | Direct OpenCV video capture and transforms | Media preview service |
| `app/utils/utilsForOpencv.js` | Direct OpenCV and IPC | Native MediaEngine API |
| `app/utils/faceDetection.js` | Electron app path/IPC, face-api.js | FaceAnalysis service and model resource locator |
| `app/utils/utilsForSqlite.js` | `better-sqlite3` | Native SQLite service or narrowly scoped C API wrapper |
| `app/utils/utilsForIndexedDB.js` | IndexedDB and frame blob cache | Preserve browser cache or migrate through a compatibility adapter |
| `app/utils/saveThumb.js` | Electron desktop path/IPC, Node Buffer | Native file service and MediaEngine export |
| `app/utils/saveMoviePrint.js` | Electron app version/IPC, Node fs/Buffer and PNG chunks | Native file service; retain PNG chunk metadata format exactly |
| `app/utils/utils.js` | Electron app path and Node fs/path/Buffer | File-system and app-path services |
| `app/store/localStorage.js` | Electron app user-data path | Native app-data directory provider |
| `app/utils/constants.js` | Electron app path | Runtime-independent constants plus injected resource paths |
| `app/webViewPreload.js` | Electron webview preload IPC for feedback form | WKWebView script message handler |

This list is a confirmed starting set, not a declaration that all dependencies have been found. Before deleting Electron, scan the complete repository for `require('electron')`, `from 'electron'`, `ipcRenderer`, `ipcMain`, `.remote`, Node built-ins, `process` globals and native `.node` addons. Review dynamic requires and configuration files too.

## Migration order

1. **Runtime adapter:** introduce a stable renderer API for app info, app data paths, file panels, save/export, Finder actions, logging and app events. Provide an Electron adapter for the existing runtime and a Swift adapter for WKWebView. This allows the same React UI to run in both during migration.
2. **IPC compatibility layer:** implement typed request/reply and event delivery in Swift, and preserve the existing event payloads while each UI feature migrates.
3. **MediaEngine:** move direct OpenCV calls from VideoPlayer, Scrub and utilsForOpencv behind a native media interface. Keep FFmpeg/OpenCV libraries where needed and build them only for arm64.
4. **Database:** retain existing SQLite schema and IndexedDB frame cache compatibility; migrate data only with explicit tested migrations.
5. **FaceAnalysis:** port the full face pipeline and preserve age/gender, landmarks, descriptors and identity/group behaviour.
6. **Exports/print:** retain exact filename rules, image output and embedded PNG chunks.
7. **Removal:** only after a repository-wide scan and feature-parity checks show no remaining Electron or Intel dependency.

## Deletion gate

Electron files, dependencies, preload scripts, legacy packaging, and old native addons may be deleted only when all corresponding services are implemented in Swift/native code, UI flows pass on the native host, existing user data opens correctly, and the complete feature-parity checklist passes.
