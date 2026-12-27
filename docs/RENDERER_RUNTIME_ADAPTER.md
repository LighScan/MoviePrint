# Renderer runtime adapter

**Status:** The shared runtime adapter is integrated into selected React actions; media workers and most legacy IPC call sites are still pending.
**Branch:** macos-native-arm64

## Purpose

MoviePrint currently mixes UI state with Electron's ipcRenderer, remote, synchronous dialogs, Node filesystem APIs, OpenCV and SQLite. A WKWebView cannot provide those Electron interfaces. The runtime adapter is the transition boundary: it selects the native bridge when hosted by Swift, or an Electron adapter when running the original application.

The adapter does not change the existing UI, Redux state, event names, payloads, or media behaviour.

## Implemented contract

Both adapters expose the same method names for the identified platform services: appInfo(), dataDirectory(), chooseVideos(), chooseExportDirectory(), saveTextFile(id, defaultPath, text), startFileAccess(path), stopFileAccess(path), revealInFinder(path), openInFinder(path, isFolder), openExternal(url), log(level, message), and subscribe(eventName, listener).

The Swift bridge also exposes subscribe(eventName, listener). Native-to-renderer events are dispatched with an event object followed by positional arguments, matching the shape expected by legacy ipcRenderer.on handlers.

The Electron adapter uses Electron's asynchronous dialog API and maps its results into the same result shape returned by the Swift bridge. It is constructed lazily; importing it in WKWebView does not import the Electron package.

## First integrated UI operation

The existing App.js Finder action now calls openInFinder(path, isFolder) through the shared adapter, its “What’s new” link calls openExternal(url), the output-folder setting uses chooseExportDirectory(), and JSON/EDL export uses saveTextFile(). The native “Add Movies” action uses the Swift file panel and passes file descriptors to the existing onDrop()/Redux import flow. Electron retains the original React dropzone picker and drag-and-drop. This preserves the original distinction: opening an output folder versus selecting a movie file in Finder. Electron continues to use its original shell operations; the native host uses NSWorkspace for Finder and external URL operations. Choosing an output folder now uses asynchronous native/Electron dialogs; cancelling preserves the existing preference. Errors are logged instead of silently ignored.

JSON/EDL export uses an NSSavePanel and an atomic UTF-8 write in the native host. Electron keeps the existing file-writing IPC handler behind its adapter. Cancelling either save dialog leaves the file untouched, and native export reports success through the same toast text used by the legacy Electron handler.

The native file descriptors include the fields consumed by the existing import action: name, path, MIME type, file size and modification time. The native file panel allows ordinary movie types and the additional divx, mkv, ogg and vob extensions accepted by the original dropzone.

## Explicitly not migrated yet

- App.js still registers and sends legacy IPC channels directly; the selected files still require the native MediaEngine and worker pipeline before importing a movie can run end-to-end in WKWebView.
- The generic Electron worker-window message relay has not been replaced by native media/database services.
- The native adapter rejects sendIPC for legacy channels until a native service handles the operation. It does not report false success.
- Synchronous Electron dialogs for movie replacement and MoviePrint import still need deliberate asynchronous UI refactoring; image export remains on the existing worker-based path.
- Direct Node fs/path/Buffer, opencv4nodejs, better-sqlite3, worker windows, IndexedDB and face-analysis dependencies remain in the renderer or workers.

This means the full React screen is **not yet runnable** in the Swift host. This change is the transport/API foundation, not a feature-complete migration.

## Migration rule

Move one operation family at a time. Preserve its visible UI flow, error/cancellation behaviour and event payloads; add regression tests; then switch the relevant call sites to the adapter. Keep the Electron implementation until the corresponding native service has passed feature-parity checks.