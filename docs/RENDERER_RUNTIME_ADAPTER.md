# Renderer runtime adapter

**Status:** Shared adapter integrated into selected React actions; native thumbnail, player/scrubber, cache-recapture, fade/scene detection, face analysis/matching, movie replacement and PNG/JPEG export paths are connected. Broader IPC and runtime parity validation remain in progress.
**Branch:** macos-native-arm64

## Purpose

MoviePrint currently mixes UI state with Electron's ipcRenderer, remote, synchronous dialogs, Node filesystem APIs, OpenCV and SQLite. A WKWebView cannot provide those Electron interfaces. The runtime adapter is the transition boundary: it selects the native bridge when hosted by Swift, or an Electron adapter when running the original application.

The adapter does not change the existing UI, Redux state, event names, payloads, or media behaviour.

## Implemented contract

The adapters expose common methods for app information, data paths, file dialogs, security-scoped file access, Finder, external links, text/image export, database access, video sessions, frame capture, fade detection, scene scanning, face-scan persistence, progress/cancellation events and saved MoviePrint import. The native media methods include `openMediaSession`, `readMediaFrame(s)`, `detectInOutPoints`, `scanScenes` and `cancelSceneScan`.

The Swift bridge also exposes subscribe(eventName, listener). Native-to-renderer events are dispatched with an event object followed by positional arguments, matching the shape expected by legacy ipcRenderer.on handlers.

The Electron adapter uses Electron's asynchronous dialog API and maps its results into the same result shape returned by the Swift bridge. It is constructed lazily; importing it in WKWebView does not import the Electron package.

The Swift host opens the existing `moviePrint_frames.db` through Apple's system SQLite library. It preserves the legacy `reduxstate`, `movielist` and per-file `frameScan_*` schemas, runs the existing 0-to-1 and 1-to-2 data migrations transactionally, and exposes Redux/scan/face database operations through the bridge. The saved Redux state is read before WKWebView starts and injected as `window.MoviePrintPersistedReduxState`; subsequent Redux saves are written through the native database service. The Electron path remains a lazy fallback to `better-sqlite3`.

The Swift host injects `window.MoviePrintNativePaths` at document start with the user's Desktop and the original `MoviePrint_v004` Application Support directory. `runtimePaths.js` resolves these synchronously for modules that initialise before React mounts. The Electron fallback continues to use `app.getPath('desktop')` and `app.getPath('userData')`. The output-folder default and SQLite database path therefore remain the same for each runtime.

## First integrated UI operation

The existing App.js Finder action now calls openInFinder(path, isFolder) through the shared adapter, its “What’s new” link calls openExternal(url), the output-folder setting uses chooseExportDirectory(), and JSON/EDL export uses saveTextFile(). The native “Add Movies” action uses the Swift file panel and passes file descriptors to the existing onDrop()/Redux import flow. Electron retains the original React dropzone picker and drag-and-drop. This preserves the original distinction: opening an output folder versus selecting a movie file in Finder. Electron continues to use its original shell operations; the native host uses NSWorkspace for Finder and external URL operations. Choosing an output folder now uses asynchronous native/Electron dialogs; cancelling preserves the existing preference. Errors are logged instead of silently ignored.

JSON/EDL export uses an NSSavePanel and an atomic UTF-8 write in the native host. Electron keeps the existing file-writing IPC handler behind its adapter. Cancelling either save dialog leaves the file untouched, and native export reports success through the same toast text used by the legacy Electron handler.

MoviePrint import now uses a native NSOpenPanel restricted to PNG and JSON files. The Swift service reads the selected file and returns either its UTF-8 JSON text or the embedded PNG tEXt keyword/value pairs; PNG chunk lengths and the signature are checked before parsing, and the original first-match behaviour for duplicate keywords is preserved. The existing React import logic then rebuilds the same Redux file/sheet structures. Source-movie file size and modification time are queried through the native file-info service. The Electron picker and fs.readFile path remain unchanged.

The native file descriptors include the fields consumed by the existing import action: name, path, MIME type, file size and modification time. The native file panel allows ordinary movie types and the additional divx, mkv, ogg and vob extensions accepted by the original dropzone.


## Additional native media integration

The React thumbnail action uses the native AVFoundation frame pipeline when hosted by Swift, but keeps its original Electron worker branch. The VideoPlayer and Scrub components are allowed to mount in native mode without an OpenCV capture object; their layout and React/CSS rendering remain unchanged. The native “Recapture all frames” action refreshes existing IndexedDB cache entries by their original frame IDs and requested frame indices, including the poster frame. Transform edits and source-movie replacement now invoke the same native per-file cache refresh rather than sending an unsupported legacy worker message. The poster is also refreshed for a movie that does not yet have a sheet.

Scene detection is connected through `media.scanScenes` and `media.cancelSceneScan`. The native service sequentially reads frames with AVAssetReader, applies the saved transform, runs the selected `meanAverage` or `histogram` detector, writes metrics to the original per-file SQLite table and emits the same completion/progress event names that the existing React code listens for. The UI then rebuilds the scene list and detection chart through its existing code. Native scene batches are streamed to the existing `receive-some-scenes-from-sceneQueue` event in the reverse-queue order expected by the React listener, with the original 15-frame preview minimum.

Face analysis now uses the original packaged face-api.js SSD MobileNet, landmark, age/gender and recognition models inside the renderer. The native scanner requests transformed JPEG frames from AVFoundation, yields between frames, supports per-file cancellation and stores the original face record schema—including 128-value descriptors—through the SQLite bridge. Face filters and face-sheet data read records asynchronously through the adapter. The native “find this face” action uses the existing descriptor-distance matcher and emits the original `receive-find-face` event. The implementation is covered by unit tests, but loading the packaged model weights inside the actual WKWebView and comparing results with the Electron worker remain release checks. Face-model load failures also update the initialisation toast so it does not remain indefinitely on screen.

## Explicitly not migrated yet

- App.js still registers and sends legacy IPC channels directly for features that have not yet been migrated. The migrated import, frame capture, fade detection and scene-scan paths use native services, but unported worker operations remain unavailable in WKWebView.
- The generic Electron worker-window message relay has not been replaced by native media/database services.
- The native adapter rejects sendIPC for legacy channels until a native service handles the operation. It does not report false success.
- Movie replacement now uses a native NSOpenPanel and validates the replacement through the native media engine before committing the new source path; Electron retains its existing synchronous dialog. Native PNG/JPEG MoviePrint export uses the existing React canvas layout, captures individual frames with AVFoundation and writes the result through Swift. PDF/print, full batch-export parity and end-to-end embedded-metadata round-trips remain unverified.
- Face detection and matching now use the packaged face-api.js models and native frame/database services. The actual WKWebView model-loading path and comparison against Electron results still require live macOS testing.
- Direct Node fs/path/Buffer, opencv4nodejs, better-sqlite3, worker windows and IndexedDB dependencies remain in other renderer modules/workers. Native SQLite state and scan/face persistence APIs exist, but not every App.js/action call site has been routed through them.

The React renderer and its browser bundle compile, but the full native app has not yet passed a live macOS launch and end-to-end validation. Unsupported legacy IPC operations still fail explicitly rather than pretending to work.

## Migration rule

Move one operation family at a time. Preserve its visible UI flow, error/cancellation behaviour and event payloads; add regression tests; then switch the relevant call sites to the adapter. Keep the Electron implementation until the corresponding native service has passed feature-parity checks.