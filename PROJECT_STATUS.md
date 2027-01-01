# MoviePrint — project status

Updated 2027-01-02. This is a handoff, not a declaration of release readiness. Update at meaningful milestones with commit/run links and actual test results.

## Diagnostic logs — 2027-01-02

Help → Show Logs in Finder creates and opens `~/Library/Logs/MoviePrint/`. New entries append to `MoviePrint-Error.log` there. Existing Desktop logs and export defaults remain unchanged. All 78 UI contract tests passed. An isolated Swift check verified folder creation, a single header and appended entries. The arm64 development bundle passed signature verification. The live Finder interaction still needs manual verification.

## Player, startup and memory improvements — 2027-01-02

- The original React layout remains in use. The hidden player skips preview capture. The visible player reuses overlapping JPEGs and decoded images, drops superseded work between six-frame batches, and prefetches up to two adjacent frames after an 80 ms pause in single-frame stepping.
- Startup opens the active movie first. IndexedDB reads target the current sheet and file-list posters in pages of 75 keys. Other sheets load on selection. A simulated critical pressure event released the player cache and forced a fresh 19-frame strip. The native bridge listens to macOS memory pressure and releases idle generator and Core Image caches. Actual system pressure and lower-memory hardware have not been tested.
- On the M5 Pro, an isolated WKWebView session added 1,000 unrelated cache entries and removed one required entry. Reload restored 64 thumbnails with just 64 object URLs. Three single-frame advances fetched five images including prefetch. A 64-image H.264 import took 0.59–0.62 s in three runs with 50 ms polling. Verified a correctly named 4096 × 2367 JPEG with the existing export path.
- Import posters now use binary delivery and a 480–960 px bound. In three local midpoint reads per size, the 4K HEVC test clip went from 556,859 bytes at full size to 27,327 bytes at 640 px, with median capture time falling from 56 to 33 ms. The same source frame was returned.
- Local checks passed for 133 renderer tests, 36 XCTest cases, one Swift Testing parity test, Flow, native dependency and asset verification. Lint reported 103 warnings and zero errors. Webpack reported three warnings. The release on GitHub remains unchanged.

## Apple Silicon performance work — 2027-01-01

Development on macos-native-arm64, based on published v5.0.3 (18943e63). The stable release and its DMG are unchanged. The production renderer still uses React and WKWebView. The benchmark and SwiftUI grid are separate SwiftPM executables excluded from the app bundle.

### Reproduce the comparison

Run from the repository root in an Apple Silicon desktop session with media access. Use an absolute movie path. Run both modes on the same input without other profiling loads.

```sh
export MOVIEPRINT_FFMPEG_PATH="$PWD/ffmpeg-dist/ffmpeg"
package=native/MoviePrintNativeHost
swift run -c release --package-path "$package" MoviePrintBench "$movie" 64 3 --serial
swift run -c release --package-path "$package" MoviePrintBench "$movie" 64 3
swift run -c release --package-path "$package" MoviePrintBench "$movie" 16 1 --scan --vision --jpeg
swift run -c release --package-path "$package" MoviePrintGridLab "$movie"
```

The benchmark takes 1–1024 grid requests and 1–20 repetitions. The preview pass always reads 64 consecutive frames. Each repetition reopens the session without flushing the system file cache. The first-batch time covers six frames in the optimized grid and one in serial mode. Use the Capture signpost with Instruments. The optional Vision and JPEG probes use up to 16 thumbnails and run separately from capture timing.

### Measurements and decisions

M5 Pro, 48 GB, macOS 27.2, release build. Median of three runs of 64 evenly spaced 640 px JPEG captures on six-second 30 fps FFmpeg testsrc2 clips. Preview p95 is the median of three per-run 95th percentiles for single requests. Timings exclude WebKit and opening the movie.

| Source | Serial grid | Async grid | Serial preview p95 | Async preview p95 |
|---|---:|---:|---:|---:|
| 1080p H.264 | 1056 ms | 308 ms | 17.6 ms | 17.1 ms |
| 4K HEVC | 1803 ms | 597 ms | 35.0 ms | 34.8 ms |
| 4K ProRes Proxy | 2915 ms | 602 ms | 50.8 ms | 42.5 ms |

- Peak memory footprint from /usr/bin/time -l rose by about 2–6 MB for these runs. Each active batch has a separate generator. Only one idle generator is retained. The transfer store is capped at 16 MiB and the scrub cache at 8 MiB or 40 frames. Keep the existing IndexedDB store for saved projects.
- A temporary isolated host with the production WKWebView renderer loaded a 64-image H.264 grid in 1.395 s on 5.0.3 and 0.706 s with the changes. Single runs, 50 ms polling. Verified a 4096 × 2367 JPEG with timecodes and a 4096 × 2362 PNG. Literal token substitution fixes the fallback filename caused by WebKit blocking dynamic code evaluation.
- Single-run additional checks covered 16, 256 and 1024 requests, VFR, a two-hour 320 × 180 loop, MKV, OGG, VOB and DivX. The loop tests seeking. Long real-world 4K memory and thermal behavior remain open.
- The standalone SwiftUI adaptive grid populated 64 images in 0.505 s and loaded a scrub preview. It omits persistence and editing and reports model readiness. This is insufficient evidence to replace the current interface.
- Direct Core Image processing of video buffers changed scene scores. Retained the original scan path. The Vision landmark probe ran on a no-face chart. It cannot validate age, gender or descriptor compatibility. The Core Graphics JPEG experiment took about 67 ms for a plain 4×4 grid and omits styling and embedded metadata. Preserve the existing face and export paths until equivalent output is established.
- The shipping renderer has no active Windows or Intel-specific branches to remove. The build remains ARM64 only, targeting macOS 14+. No approximate seeking or speculative prefetch was enabled. Validate input-to-display latency, energy and memory on an 8 GB M1 before drawing wider conclusions.
- Local checks passed for 129 renderer tests, 36 XCTest cases, one Swift Testing parity test, Flow, native dependency and asset verification. Lint had 103 warnings and no errors. Webpack reported three warnings.

## v5.0.3 release preparation — 2026-12-31

- The Dock and Main window command reopen the single MoviePrint window. The owner confirmed Dock reopening. Grid labels have a 10 px preview minimum while printed sizes remain proportional. Visual confirmation of the timestamp preview is pending.
- Local Apple Silicon checks passed for all 36 native tests with macOS media access, 126 renderer tests, Flow and the native dependency audit. Lint had 105 warnings and no errors. Reuse the v5.0.2 Finder DMG layout and ad-hoc signing.

## Published v5.0.0 — 2026-12-30

- First public Apple Silicon release https://github.com/LighScan/MoviePrint/releases/tag/v5.0.0 at 4ebd1e90da009b8ddfe3fe111eba88aeefe2621a. Both master and macos-native-arm64 advanced by fast-forward from their prior tips. Old master 4e973759 remains in history. This entry supersedes the earlier local-only and unpublished notes.
- CI https://github.com/LighScan/MoviePrint/actions/runs/52659766089 passed all four jobs including 36 native tests and the arm64-only host and FFmpeg audit. Fixed the missing Babel/React install from run 52659552016. Local renderer suite passed 122 tests.
- Public latest-release API verified. Re-downloaded MoviePrint-5.0.0-macOS-arm64.zip without authentication, matched local bytes and SHA-256 759e8c2f2574bad35dd8cd35e936b622e30923f38511c2bfcbf2be2f6839dd56, extracted and verified strict deep signature. Uploaded SHA256SUMS.txt and FFmpeg-7.1.1-Sources.zip alongside the app.
- Ad-hoc signed, no Developer ID Application certificate available, no notarization. Gatekeeper may block first launch. Prior manual acceptance gaps still apply. Use a new version for subsequent releases and leave this tag intact.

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

## Historical verification — 2026-12-29 (superseded)
- Checkout: `/Users/LighScan/Documents/MoviePrint`, clean starting HEAD `d596c9f71e38f4882efd6bd6b1ee77524b44ebb1`, branch `macos-native-arm64`. GitHub issue search returned no open issues.
- Latest baseline CI run https://github.com/LighScan/MoviePrint/actions/runs/52604539525 passed renderer jobs but failed native test compilation: missing `await` in the ratio-based fade test. Fixed locally; not yet committed or pushed.
- Local hardware/toolchain: arm64, `/Applications/Xcode.app/Contents/Developer`, Swift 6.4.2, macOS 27.2 SDK. Xcode folder-workspace BuildProject returned no build log; SwiftPM release build succeeded.
- Installed isolated Node 22.24.0 ARM64 (official SHA-256 verified) and Yarn 1.22.22 under `/tmp/movieprint-toolchain`; root and app frozen-lockfile installs succeeded without lockfile changes. Homebrew installation was blocked by sandbox writes; no shell profile changes made.
- Passed: lint, Flow, all 117 renderer tests, native dependency audit, resource copying and production renderer build. Renderer has three bundle-size/code-splitting warnings; dependency peer warnings remain.
- Downloaded and verified pinned LGPL FFmpeg 7.1.1, generated legacy fixtures. The historical MP4 fixture emits FFmpeg decoding warnings; do not treat it as a pristine media reference.
- All 35 Swift tests passed with macOS media-service access (4.38 seconds test execution). Sandboxed tests fail codec-session creation; use an authorized unsandboxed run for AVFoundation/VideoToolbox. Writable cache overrides: `CLANG_MODULE_CACHE_PATH=/tmp/movieprint-toolchain/clang-cache` and `SWIFTPM_MODULECACHE_OVERRIDE=/tmp/movieprint-toolchain/swift-cache`; SwiftPM needed `--disable-sandbox` inside the tool sandbox.
- Packaged `release/MoviePrint.app`; both Mach-O executables are arm64, plist validates, and strict deep ad-hoc signature verification passes. GUI acceptance is in progress, not yet verified.
- Build/test logs for this session: `/tmp/movieprint-toolchain/*.log` (temporary; preserve relevant evidence before clearing).

## Evaluation build — 2026-12-30

- Started clean at 325ebe2e on macos-native-arm64. That commit already includes the missing await and dependency changes. GitHub returned no open issues and no workflow runs for that SHA. The old failed run above is historical. Local code commit 3f8e50abf6efb99ed518aef9a10cd568823f8e91 has not been pushed or verified by CI.
- Delivered and launched /Users/LighScan/Documents/MoviePrint/release/MoviePrint.app. Its release executable UUID matches the SwiftPM output. The host and bundled FFmpeg 7.1.1 are the only Mach-O files, both arm64. FFmpeg executed, plist and strict deep codesign verification passed, icon matches resources/icon.icns, asset checks passed for 80 CSS references and six model shards. Ad-hoc development signature only. No notarization.
- Local arm64 Xcode Swift 6.4.2, Node 22.24.0 and Yarn 1.22.22. Xcode folder BuildProject returned no log. Used SwiftPM with macOS media access. Root and app frozen installs passed offline. Lint passed with 105 existing warnings and five fewer suppressed import-order violations. Flow and native dependency audit passed. All 120 renderer tests and 36 Swift tests passed (4.266 seconds Swift suite), including repeated concurrent opens and a full-size MKV midpoint poster. Production renderer built with three size/code-splitting warnings.
- Fixed blank startup (Babel inline JSX emitted legacy React elements) and drag-and-drop crash during import (Webpack 5.114.5 rewrote the manager guard incorrectly). Keep JS compression off until a production WKWebView import passes with it enabled. Identifier mangling and CSS minification remain enabled. WebKit errors now retain exception text alongside stack frames.
- Native repeated opens reuse an unchanged active decoder. Remuxed video must support the poster seek or fall back to transcoding. The MKV integration test failed before this change and passed afterwards. Subsequent sessions can reuse the transcoded proxy.
- Export now targets the full-size offscreen grid instead of the preview with the same ID. A bounded layout wait handles suspended animation frames in covered windows. Observed the original 1147-pixel preview export and verified the corrected 4096-pixel output.

## Functional evidence and remaining work

- A temporary instrumented Swift host used the packaged production renderer, native bridge, isolated persistent WebKit store, redirected Desktop and separate SQLite data. A nonpersistent WebKit store failed IndexedDB Blob writes and does not model the shipping configuration. The harness drove file drops and Save MoviePrint. The unmodified signed bundle was separately launched and its process verified.
- Generated five-second MP4 chart → 16 thumbnails → selected JPG → 4096×2362 JPEG. Visually inspected the exported 4×4 sheet with distinct frames. Repository MKV → 16 thumbnails → default 4096×2362 PNG. Observed the centered quick bar above the grid. A failed import produced readable MoviePrint-Error.log in the isolated destination. Temporary evidence under /tmp/movieprint-quality and /tmp/movieprint-matroska. Logs, isolated Node/Yarn, PersistentHost.swift and PersistentDriver.swift under /tmp/movieprint-toolchain are ephemeral. The driver currently targets MKV. Use a fresh output directory for each run to avoid stale results.
- Next priority is to make the production WKWebView smoke check reproducible in the repo. Exercise the signed app directly with user-selected output folders, existing libraries, thumbnail and batch export, playback, editing, scene/face scans and cancellation. Measure scrubbing latency. Verify quick bar with titles and details, contact mail handoff, GitHub Releases responses, real Desktop permissions and denial. Automated contracts do not establish full UI parity.
- Keep auditing dependency compatibility, lint debt and distribution licenses. Confirm CI after authorized push. No public release or notarization performed.

## Frame refresh and save completion — 2026-12-30

- Follow-up to 3f8e50ab. Renderer modules had independent event registries, so decoded image URLs and save completion never reached App. Share local listeners per native bridge, merge batched URL updates and reject stale frame metadata. Clear progress on the completion event, guard repeated clicks during export and update the button, tooltip and naming label to use “contact sheet”.
- All 121 renderer tests, Flow, lint (105 existing warnings), dependency verification and production build (three existing warnings) passed. Swift sources unchanged. The temporary WKWebView driver exercised the frame-change handler on a generated MP4. Frame 0 → 3 produced a new decoded image, all 16 thumbnails loaded and returning to frame 0 reused the original URL without a cache refresh. Two consecutive saves wrote separate JPEGs and both cleared the spinner. Evidence in /tmp/movieprint-refresh and /tmp/movieprint-repeat. Final JS matches the tested bundle byte for byte.

## Contact sheet header — 2026-12-30

- Replaced the wide wordmark with the square app icon. Flex layout reserves the icon column and allows the full filename to wrap, including long names without spaces. The header uses its existing height as a minimum. The icon size remains independent of line count.
- WKWebView blocked JPEG encoding with an external file URL for the icon. Webpack now embeds the existing PNG and the asset verifier checks the built data URL. Keep the relative app/img/MoviePrint-icon.png symlink to resources/icon.png.
- Production WKWebView harness with path, details and timeline enabled measured one line at 68.6 px header height for chart.mp4 and three lines at 95.9 px for a 219-character name. Both icons were 22.3 px wide with 8.6 px separation. Verified JPEGs at 4096×2657 and 4096×2705 and visually inspected the long export. Temporary evidence in /tmp/movieprint-shorttitle and /tmp/movieprint-longtitle. All 122 renderer tests, lint, Flow, dependency and asset checks passed. Existing 105 lint warnings and three Webpack warnings remain.

## Header spacing follow-up — 2026-12-30

- Added MOVIEPRINT above the larger icon, increased the default header height and reserved 10% of the header content width between branding and filename. Longer titles still expand the header.
- Production WKWebView checks with all header options enabled measured a 38.25 px icon and 95.78 px gap. Short title header increased from 68.58 to 86.47 px at the tested window size. The 219-character title used three lines and a 93.03 px header. Both JPEG saves passed. Inspected the long-title JPEG. Temporary evidence under /tmp/movieprint-brandshort and /tmp/movieprint-brandlong. All 122 renderer tests, lint, Flow and dependency checks passed with the existing warnings.

## Slider tooltips, Advanced and Contact us — 2026-12-30

- Settings and floating-menu slider values now appear on hover and unmount on leave. Renamed Experimental to Advanced. The owner now requests the Contact us subject “MoviePrint: feedback/suggestion/question” with the existing recipient and empty body.
- Production WKWebView smoke check confirmed Advanced and tooltip counts 0 → 1 → 0 across synthetic mouse entry and exit. Intercepted the mailto URL at the Swift bridge and verified the decoded address and subject without launching Mail. Evidence under /tmp/movieprint-tips. All 122 renderer tests, lint, Flow and dependency checks passed. Existing 105 lint warnings and three production build warnings remain.

## Drag-and-drop installer for v5.0.0 — 2026-12-30

- Added MoviePrint-5.0.0-macOS-arm64.dmg and its .sha256 file to the existing release and updated its installation instructions. The ZIP remains available and v5.0.0 still points to 4ebd1e90. The app signature and notarization status are unchanged.
- Verified the compressed disk image, mounted read-only, compared the app recursively to the verified release ZIP, checked strict deep signing, /Applications symlink, background alias and Finder icon positions. Re-downloaded both public assets and verified SHA-256 8ad8d80e63952fdd87b9feada4c0588a8e7b477b470ca0ccdf5d92362a3cf066. No installation into the user's Applications folder was performed.
- Future builds on macOS 27 with Xcode: activate a Python environment containing ds_store==1.3.4 and mac_alias==2.2.4, then run bash scripts/package-native-dmg.sh after native packaging. An optional first argument selects a verified MoviePrint.app. Requires disk services and uses a temporary APFS volume. Check available capacity if the app grows beyond the current 128 MB image size.

## 5.0.1 installer correction — 2026-12-30

- The original disk image opened sorted by name with no background. Finder now saves the layout and background bookmark. Build on a logged-in Mac with Finder automation enabled using `bash scripts/package-native-dmg.sh`. The previous Python environment is no longer needed.
- Reopened the corrected compressed image read-only and visually verified MoviePrint on the left, the arrow pointing right and Applications on the right. Verified the signed app is identical to the release build. The v5.0.1 tag remains at 1ba9443b.
- Replaced the GitHub DMG and verified the public download against SHA-256 `2910cff9342e34624593a36620d3db9a3102b80a471d2d3eabd36cf0308236a8`. A separate packaging run also passed.
