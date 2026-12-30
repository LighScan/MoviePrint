# MoviePrint — project status

Baseline: 2026-12-29. This is a handoff, not a declaration of release readiness. Update at meaningful milestones with commit/run links and actual test results.

## Repository and architecture
- Repository: LighScan/MoviePrint; active branch: macos-native-arm64.
- Swift package: native/MoviePrintNativeHost. Existing React UI runs in WKWebView.
- Root package version: 5.0.0. Native packaging: scripts/package-native-macos.sh.
- CI: .github/workflows/native-arm64.yml; native job uses macos-26 and asserts arm64. Linux renderer-only jobs are acceptable.
- Intended local development environment: Apple Silicon Mac with Xcode and Codex. GitHub remains the source of truth and independent CI.

## Dependency snapshot
Root manifest inspected on 2026-12-29: React/React DOM ^19.3.1, @dnd-kit/react ^0.5.4, ESLint ^10.17.0, Flow ^0.340.0, Webpack ^5.114.4, Node >=22.18.0, Yarn 1.22.22. These are manifest constraints, not verified installed versions or claims of latest releases. Audit root and app lockfiles, remaining legacy packages and compatibility before further upgrades.

## Recent fixes to preserve
- 2ad13e8: shared FFmpeg proxy cache across temporary export sessions.
- 51b058a: replacement import queue-head changes.
- 4858404: final-decodable-frame fade detection.
- 7d53f9b: cancel active scene readers on session close.
- cff7174 / 3c27322: cancel face scans on removal and renderer shutdown.
- b3fbfb9 / f4984e5: enforce native ARM64 macOS runner and workflow contracts.

## Local verification — 2026-12-29 (in progress)
- Checkout: `/Users/LighScan/Documents/MoviePrint`, clean starting HEAD `d596c9f71e38f4882efd6bd6b1ee77524b44ebb1`, branch `macos-native-arm64`. GitHub issue search returned no open issues.
- Latest baseline CI run https://github.com/LighScan/MoviePrint/actions/runs/52604539525 passed renderer jobs but failed native test compilation: missing `await` in the ratio-based fade test. Fixed locally; not yet committed or pushed.
- Local hardware/toolchain: arm64, `/Applications/Xcode.app/Contents/Developer`, Swift 6.4.2, macOS 27.2 SDK. Xcode folder-workspace BuildProject returned no build log; SwiftPM release build succeeded.
- Installed isolated Node 22.24.0 ARM64 (official SHA-256 verified) and Yarn 1.22.22 under `/tmp/movieprint-toolchain`; root and app frozen-lockfile installs succeeded without lockfile changes. Homebrew installation was blocked by sandbox writes; no shell profile changes made.
- Passed: lint, Flow, all 117 renderer tests, native dependency audit, resource copying and production renderer build. Renderer has three bundle-size/code-splitting warnings; dependency peer warnings remain.
- Downloaded and verified pinned LGPL FFmpeg 7.1.1, generated legacy fixtures. The historical MP4 fixture emits FFmpeg decoding warnings; do not treat it as a pristine media reference.
- All 35 Swift tests passed with macOS media-service access (4.38 seconds test execution). Sandboxed tests fail codec-session creation; use an authorized unsandboxed run for AVFoundation/VideoToolbox. Writable cache overrides: `CLANG_MODULE_CACHE_PATH=/tmp/movieprint-toolchain/clang-cache` and `SWIFTPM_MODULECACHE_OVERRIDE=/tmp/movieprint-toolchain/swift-cache`; SwiftPM needed `--disable-sandbox` inside the tool sandbox.
- Packaged `release/MoviePrint.app`; both Mach-O executables are arm64, plist validates, and strict deep ad-hoc signature verification passes. GUI acceptance is in progress, not yet verified.
- Build/test logs for this session: `/tmp/movieprint-toolchain/*.log` (temporary; preserve relevant evidence before clearing).

## Verification baseline
Last recorded CI run before this documentation handoff: https://github.com/LighScan/MoviePrint/actions/runs/52600398729 (f4984e5). Renderer jobs had passed; native packaging was queued at the last recorded check. This is historical status, not a live check. Earlier Intel run was cancelled and is not acceptable evidence. Recheck latest branch HEAD and workflow runs before relying on any result. Documentation commits may trigger a fresh workflow.

## Next priorities
1. Establish local ARM64 build/test loop using Xcode toolchain and repository scripts.
2. Verify latest native tests and packaged app; launch and test actual movie import and contact-sheet JPEG export. Confirm Desktop error log and investigate any crashes.
3. Verify visual parity, centered quick bar, frame-selection responsiveness, contact action, icon and GitHub Releases update checking.
4. Continue dependency audit and upgrades in small tested increments; reduce lint debt and remove obsolete code.
5. Run full regression suite, validate all bundled executable architectures and signing, and deliver a testable ARM64 app. Record any manual tests still required.

## Open acceptance items
- [ ] Current HEAD passes lint, Flow, renderer and native tests.
- [ ] Packaged app launches on real Apple Silicon without Rosetta.
- [ ] Real movie import and JPEG contact-sheet export verified.
- [ ] UI parity and all original workflows verified.
- [ ] Dependency and Electron-remnant audit complete.
- [ ] Performance, cancellation and error logging verified.
- [ ] Final development artifact available; signing/notarization status disclosed.

Do not mark items complete without evidence. See AGENTS.md for permanent requirements.
