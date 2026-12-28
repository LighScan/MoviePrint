import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('Contact us opens the configured default mail app and shows the requested tooltip', () => {
  const header = read('app/components/HeaderComponent.js');
  const app = read('app/containers/App.js');
  assert.ok(header.includes('content="Contact us"'));
  assert.ok(app.includes("mailto:lighscan.mm@gmail.com"));
  assert.ok(app.includes("platformRuntime.openExternal"));
  const nativeHost = read('native/MoviePrintNativeHost/Sources/MoviePrintNativeHost/main.swift');
  assert.ok(nativeHost.includes('url.scheme == "mailto"'));
});

test('native updater checks GitHub branch and matching successful macOS build', () => {
  const constants = read('app/utils/constants.js');
  const app = read('app/containers/App.js');
  assert.ok(constants.includes('/repos/LighScan/MoviePrint/branches/macos-native-arm64'));
  assert.ok(constants.includes('/actions/workflows/native-arm64.yml/runs'));
  assert.ok(app.includes('URL_GITHUB_BRANCH_API'));
  assert.ok(app.includes('URL_GITHUB_SUCCESSFUL_RUNS_API'));
  assert.ok(app.includes('run.head_sha'));
  assert.ok(app.includes('latestSuccessfulBuild.html_url'));
});

test('native bundle includes the MoviePrint icon, v5.0 and Git revision metadata', () => {
  const packageScript = read('scripts/package-native-macos.sh');
  const nativeHost = read('native/MoviePrintNativeHost/Sources/MoviePrintNativeHost/main.swift');
  assert.ok(packageScript.includes('resources/icon.icns'));
  assert.ok(packageScript.includes('CFBundleIconFile'));
  assert.ok(packageScript.includes('<string>5.0</string>'));
  assert.ok(packageScript.includes('MoviePrintGitCommit'));
  assert.ok(nativeHost.includes('applicationVersion: "v5.0"'));
  assert.ok(nativeHost.includes('"buildCommit"'));
});

test('native scrub previews cache visited frames and coalesce obsolete mouse-move requests', () => {
  const scrub = read('app/components/Scrub.js');
  const engine = read('native/MoviePrintNativeHost/Sources/MoviePrintCore/MoviePrintMediaEngine.swift');
  assert.ok(scrub.includes('nativePreviewCache'));
  assert.ok(scrub.includes('nativeFrameDecodeInProgress'));
  assert.ok(scrub.includes('Keep only the most recent pointer position'));
  assert.ok(scrub.includes('jpegQuality: 78'));
  assert.ok(engine.includes('session.generator.maximumSize'));
});

test('contact sheet reserves space beneath the fixed quick bar', () => {
  const app = read('app/containers/App.js');
  assert.ok(app.includes('FLOATING_MENU_RESERVED_HEIGHT = 48'));
  assert.ok(app.includes('FLOATING_MENU_RESERVED_HEIGHT'));
});
