# MoviePrint — agent instructions

## Mission and priority order
1. Stability: fix crashes, movie import, media processing and contact-sheet export first.
2. Complete and maintain the native Apple Silicon migration.
3. Modernize dependencies and development tooling.
4. Simplify code and improve performance without regressions.
5. Perform full regression testing and deliver a runnable packaged app.

The owner directs the product in plain language and is not expected to write code. Work autonomously through implementation, debugging, tests and packaging; do not ask for routine approval to continue. Ask only for consequential product decisions, required permissions, destructive actions or manual acceptance testing.

## Non-negotiable architecture
- Native macOS ARM64 only; Swift host, WKWebView and existing React renderer. No Electron, Intel support, Rosetta or Intel cross-compilation as a substitute for native testing.
- Native macOS CI must use an ARM64 runner (currently macos-26); assert Darwin and arm64. Linux browser-only CI is acceptable.
- All shipped executable code, including bundled FFmpeg, must be ARM64. Verify architectures and execute the pinned FFmpeg on ARM64 in tests.
- Preserve the original interface, layout, styling, features, keyboard shortcuts and workflows. Do not redesign or remove functionality without approval.
- Keep the Swift/React boundary small, clear and maintainable. Avoid needless frameworks, bridges, abstractions and rewrites.
- Support recent Apple Silicon Macs and recent macOS releases; do not silently raise the deployment target or promise untested compatibility.

## Functional acceptance requirements
- Import movies reliably, including legacy containers supported by the existing FFmpeg fallback.
- Save MoviePrint must actually write the contact sheet JPEG to the selected destination. Preserve existing export options and thumbnail export.
- Keep the transparent quick-action bar horizontally centered and above the contact sheet, never obscuring title or movie details.
- Frame selection/scrubbing must feel responsive; measure performance and avoid unnecessary decoding.
- Contact button tooltip exactly "Contact us"; open a blank message in the default mail app addressed to lighscan.mm@gmail.com.
- Use the existing MoviePrint application icon.
- Check GitHub Releases in LighScan/MoviePrint, not Actions builds. When a newer release exists, open the Releases page. No automatic installation or false update notification when no release exists.
- On failures, produce a readable ~/Library/Logs/MoviePrint/MoviePrint-Error.log with useful diagnostics; avoid secrets and unnecessary personal data. Handle denied log folder access gracefully. Do not hide root causes behind generic Reset/Reload screens.
- Preserve scene and face detection, cancellation, media playback, contact-sheet editing and all existing features.

## Regression protection
Preserve fixes for shared FFmpeg proxy caching across temporary sessions, replacement import queue-head changes, final-decodable-frame fade detection, scene reader cancellation and stale scan isolation, and face scan cancellation on removal, clear, replacement and renderer unmount. Add meaningful regression tests for new fixes. Audit resource lifetimes, temporary files, concurrency, memory and error propagation.

## Dependencies
Use current stable compatible releases, including major upgrades when appropriate. Inspect both root and app manifests and lockfiles. React 19, dnd-kit, ESLint modernization and Flow are established directions; verify current state before changing them. Do not redo completed migrations. Upgrade in logical increments, test compatibility, remove unused and Electron-related dependencies, and document justified blockers. Do not suppress new errors, weaken tests or pin obsolete versions merely to avoid work. Existing lint debt must be reduced, not expanded. Keep lockfiles reproducible; review dependency licenses and bundled FFmpeg distribution obligations.

## Local development and verification
- Read PROJECT_STATUS.md, inspect git status, current branch, recent commits and workflow results before starting. Work on macos-native-arm64 unless instructed otherwise; preserve user changes.
- Use the installed native Xcode/Swift toolchain on Apple Silicon. Check uname -m, xcode-select -p and swift --version. The Swift package is native/MoviePrintNativeHost; an Xcode project rewrite is not required.
- Follow package.json and .github/workflows/native-arm64.yml as the current command reference. Use the repository's declared Node/Yarn versions; install root and app dependencies using their lockfiles.
- Run yarn lint, yarn flow-check, yarn test, node scripts/verify-native-dependencies.mjs, yarn includeInDist and the native renderer build (yarn build-renderer-native with the workflow's environment).
- Fetch pinned ARM64 FFmpeg using bash scripts/fetch-ffmpeg-macos-arm64.sh ffmpeg-dist. Generate legacy-container fixtures as specified in CI. Run MOVIEPRINT_FFMPEG_PATH="$PWD/ffmpeg-dist/ffmpeg" swift test --package-path native/MoviePrintNativeHost.
- Build with swift build --package-path native/MoviePrintNativeHost --configuration release. Package using scripts/package-native-macos.sh and its documented environment; inspect the script before invoking it.
- Verify release/MoviePrint.app, renderer assets, icon, Info.plist, FFmpeg and host architecture with lipo, and codesign --verify --deep --strict. Launch the packaged app and exercise real import/export and failure paths where permissions permit. Use Xcode debugger/Instruments when useful.
- Keep GitHub Actions as independent verification. Never substitute a successful compile for functional testing. Distinguish automated tests, manual tests and unverified behavior.

## Working and delivery rules
Investigate root causes, make focused changes, test each increment and review diffs. Never disable tests or conceal failures. Do not overwrite unrelated user work, force-push, publish releases or change credentials without authorization. Commit verified changes with meaningful messages and push to the agreed branch when authorized. Keep PROJECT_STATUS.md current at meaningful milestones, recording evidence, remaining issues and next steps; avoid needless documentation-only CI churn.

## Definition of done
No Electron or Intel runtime; ARM64 native host and FFmpeg; original UI and functionality preserved; dependencies audited and modernized; lint, Flow, renderer and native tests pass; actual movie import and JPEG export verified; quick bar, frame selection, contact action, icon, release checking and error logging verified; signed development bundle launches and is available to test; no known critical bugs. Clearly disclose remaining warnings, untested paths, signing/notarization limitations and blockers. Never claim completion without evidence.
