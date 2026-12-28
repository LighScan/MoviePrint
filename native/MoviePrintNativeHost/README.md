# MoviePrint native macOS host

The native branch uses a SwiftUI/AppKit application shell with the existing React interface rendered in WKWebView. The original Electron implementation remains available and unchanged on `master`; development for the native app is isolated on `macos-native-arm64`.

## What is in place

- A macOS 14+ Swift host with the original MoviePrint bundle identifier, application-support folder and dark window background.
- A versioned JavaScript bridge injected before the React application starts, including native Desktop and Application Support paths.
- A browser-targeted Webpack renderer that bundles the React runtime for WKWebView and excludes the Electron worker windows. The regular Electron renderer configuration is kept separately.
- The original React/CSS screens, controls and print-grid components remain the UI. No SwiftUI redesign has been introduced.
- Native movie selection, file metadata, MoviePrint PNG/JSON reading, text export, individual thumbnail export, PNG/JPG contact-sheet export, Finder actions and external links.
- AVFoundation frame decoding, transforms, video preview/scrubbing, thumbnail-cache refresh, fade-point analysis and both existing shot-detection methods.
- Face detection uses the original face-api.js models and descriptor schema, with AVFoundation frames and native SQLite persistence; face filters and find-face matching use the existing React logic.
- The original scan SQLite table structure is retained; native operations write into it. PNG project exports retain the original MoviePrint `tEXt` metadata fields.
- Native file operations use atomic writes, and the renderer can report progress and cancellation through the bridge.
- The packaging script enforces an arm64-only executable and macOS 14 minimum version. CI verifies all four bundled face-model manifests and each referenced weight shard before packaging.

## Still incomplete or requiring real-media verification

The native application is not yet a feature-complete replacement for Electron. In particular:

- Packaged face-model loading inside WKWebView and face-analysis parity against the Electron worker still need live macOS verification.
- Remaining worker/IPC operations and less common import/export edge cases still need native integration.
- PDF/print workflows and some less common export modes still need native integration.
- PNG/JPEG export is connected through the existing React canvas layout and Swift file writer, but output fidelity, batch completion and embedded-metadata round-trips need validation. PDF/print remains unported.
- Native frame output, transforms, scene boundaries, face results, image colours and large contact-sheet rendering need comparison against the original app on representative real videos.
- The full user workflow—including restart/reopen, missing source media, permission changes and long-running batch jobs—has not yet been validated in a running macOS app.
- Signing, notarization, updater/distribution and recovery procedures are not configured.

Do not remove the Electron workers, OpenCV or legacy persistence code until the corresponding native feature is implemented and passes the parity checks.

## Build requirements

Use an Apple Silicon Mac with Xcode Command Line Tools and Yarn 1. The native renderer build is browser-targeted and does not need the legacy Electron native bindings to be rebuilt. The native Swift host is compiled explicitly for `arm64`; this can run on an Apple Silicon Mac directly or cross-compile from an Intel macOS runner with the Xcode SDK.

Install the existing JavaScript dependencies without executing the old Electron/OpenCV postinstall rebuild:

```bash
yarn install --ignore-scripts --frozen-lockfile
yarn --cwd app install --ignore-scripts --no-lockfile
```

Run the renderer and Swift tests/build. On an Intel Mac, the Swift build commands still target Apple Silicon via `--arch arm64`:

```bash
yarn includeInDist
yarn build-renderer-native
node --experimental-default-type=module --test scripts/test-runtime-paths.mjs scripts/test-native-runtime.mjs scripts/test-native-thumbnails.mjs scripts/test-native-export.mjs scripts/test-native-faces.mjs
swift test --package-path native/MoviePrintNativeHost
swift build --package-path native/MoviePrintNativeHost --configuration release --arch arm64
```

Build the local app bundle:

```bash
bash scripts/package-native-macos.sh
```

The generated app is currently for local development and is ad-hoc signed only. It is not Developer ID signed or notarized, and it is not ready to replace the existing Electron app. CI publishes a short-lived macOS ARM64 test-build artifact after all packaging checks pass.

## Design and verification documents

- [Apple Silicon native migration plan](../../docs/APPLE_SILICON_NATIVE_MIGRATION.md)
- [Native media-engine contract and parity gaps](../../docs/NATIVE_MEDIA_ENGINE_CONTRACT.md)
- [Renderer runtime adapter status](../../docs/RENDERER_RUNTIME_ADAPTER.md)
- [UI visual-preservation baseline](../../docs/UI_VISUAL_PRESERVATION.md)
- [Reference screenshot inventory](../../docs/REFERENCE_SCREENSHOTS.md)
