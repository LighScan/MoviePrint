# MoviePrint native macOS host prototype

This is the first additive step toward the native macOS architecture. It does **not** replace the existing Electron application yet.

## Current prototype

- SwiftUI/AppKit owns the macOS application window.
- WebKit (`WKWebView`) is the planned host for the existing React interface.
- The initial window size follows the current app's 1366 × 768 default, and the canvas background remains `#1e1e1e`.
- A versioned `window.MoviePrintNative.request(method, params)` bridge is injected at document start.
- Native bridge methods cover app information, movie selection, export-folder selection, MoviePrint PNG/JSON reading, source-file metadata, text export, file-access lifetime, Finder reveal, external links and logging.
- The bridge returns explicit errors for methods that have not been migrated; it must never report an unsupported operation as successful.
- The package script refuses to run on Intel and checks that its executable contains only `arm64`.

## Important limitation

The current React renderer is still Electron-dependent. For example, the main application uses dozens of `ipcRenderer` calls, and multiple renderer modules directly load `opencv4nodejs`, `better-sqlite3`, TensorFlow Node bindings, Node built-ins and `electron.remote`.

Consequently, the old renderer cannot yet be loaded as a working application in plain WKWebView. The bridge and native host are scaffolding for a staged migration. The existing thumbnail actions now capture in the native engine, store the JPEGs in the existing Dexie cache, and preserve the original frame/order and colour update events. Selected React actions now use the shared runtime adapter, including native movie selection, text export and MoviePrint project-file reading. Project-file reading preserves embedded PNG tEXt metadata, but completing the import still requires the legacy OpenCV worker to be replaced. The existing Electron build remains untouched and is still the only feature-complete runtime at this point.

## Build the Swift host

On an Apple Silicon Mac with Xcode Command Line Tools installed:

```bash
node --experimental-default-type=module --test scripts/test-runtime-paths.mjs scripts/test-native-runtime.mjs scripts/test-native-thumbnails.mjs
swift test --package-path native/MoviePrintNativeHost
swift build --package-path native/MoviePrintNativeHost --configuration release
```

To assemble a local development app bundle (after installing the existing Yarn dependencies):

```bash
bash scripts/package-native-macos.sh
```

The generated app bundle is unsigned/ad-hoc signed for local development. It is not ready for distribution, notarization or daily use yet.

The required decoder, thumbnail, shot-detection, fade-detection and face-analysis behaviour is mapped in [docs/NATIVE_MEDIA_ENGINE_CONTRACT.md](../../docs/NATIVE_MEDIA_ENGINE_CONTRACT.md). The contract was derived from the current worker and UI call sites; it does not imply that the media engine itself has been ported.

## Next implementation stages

1. Capture screenshot and interaction baselines for the current interface.
2. Continue replacing direct Electron app/remote/file APIs with the shared runtime adapter, including movie replacement and the remaining dialogs.
3. Map the existing IPC channels into bridge requests/events without changing the user workflow.
4. Move video metadata, frame capture, transforms, image export and shot detection to the arm64 native media engine.
5. Port face detection/recognition while preserving age/gender, descriptors and face-group data.
6. Preserve SQLite and IndexedDB data, MoviePrint PNG metadata and export compatibility.
7. Only then enable the complete React UI in WKWebView and retire the Electron runtime.
