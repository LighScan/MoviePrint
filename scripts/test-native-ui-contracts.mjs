import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const normalizeCssDataUris = require('./normalize-css-data-uris-loader.cjs').normalizeCssDataUris;

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('packaging rejects Intel, Rosetta and non-macOS hosts before building or changing the bundle', () => {
  const directory = mkdtempSync(join(tmpdir(), 'movieprint-package-host-'));
  try {
    writeFileSync(join(directory, 'uname'), '#!/bin/sh\nif [ "$1" = "-s" ]; then echo "$TEST_HOST_OS"; else echo "$TEST_HOST_ARCH"; fi\n', { mode: 0o755 });
    const script = fileURLToPath(new URL('./package-native-macos.sh', import.meta.url));
    [
      ['Darwin', 'x86_64', /requires a native Apple Silicon/],
      ['Linux', 'aarch64', /must run on macOS/],
    ].forEach(([os, arch, message]) => {
      const result = spawnSync('/bin/bash', [script], {
        env: { ...process.env, PATH: `${directory}:/usr/bin:/bin`, TEST_HOST_OS: os, TEST_HOST_ARCH: arch },
        encoding: 'utf8',
        timeout: 5000,
      });
      assert.equal(result.error, undefined);
      assert.equal(result.status, 1);
      assert.match(result.stderr, message);
      assert.equal(result.stdout, '');
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Contact us opens the configured default mail app and shows the requested tooltip', () => {
  const header = read('app/components/HeaderComponent.js');
  const app = read('app/containers/App.js');
  assert.ok(header.includes('content="Contact us"'));
  assert.ok(app.includes("encodeURIComponent('MoviePrint: feedback/suggestion/question')"));
  assert.match(app, /mailto:lighscan\.mm@gmail\.com\?subject=\$\{subject\}/);
  assert.ok(app.includes("platformRuntime.openExternal"));
  const nativeHost = read('native/MoviePrintNativeHost/Sources/MoviePrintNativeHost/MoviePrintNativeHostApp.swift');
  const subject = encodeURIComponent('MoviePrint: feedback/suggestion/question');
  assert.ok(nativeHost.includes(`case "mailto:lighscan.mm@gmail.com?subject=${subject}"`));
  assert.ok(nativeHost.includes('try await requireClick("onOpenFeedbackFormBtn")'));
});

test('native updater checks published GitHub Releases, not workflow builds', () => {
  const constants = read('app/utils/constants.js');
  const app = read('app/containers/App.js');
  const host = read('native/MoviePrintNativeHost/Sources/MoviePrintNativeHost/MoviePrintNativeHostApp.swift');
  assert.ok(host.includes('https://api.github.com/repos/LighScan/MoviePrint/releases/latest'));
  assert.ok(host.includes('try await requireClick("checkForUpdatesBtn")'));
  assert.ok(constants.includes('https://github.com/LighScan/MoviePrint/releases'));
  assert.ok(app.includes('platformRuntime.latestRelease()'));
  assert.ok(app.includes('URL_GITHUB_RELEASES_PAGE'));
  assert.ok(app.includes('compareVersions(latestVersion, installedVersion)'));
  assert.ok(app.includes('No MoviePrint releases have been published on GitHub yet.'));
  assert.ok(!constants.includes('/branches/macos-native-arm64'));
  assert.ok(!constants.includes('/actions/workflows/native-arm64.yml/runs'));
  assert.ok(!app.includes('URL_GITHUB_SUCCESSFUL_RUNS_API'));
});

test('quick bar stays centered on one row and clears the header in narrow windows', () => {
  const quickBar = read('app/components/FloatingMenu.css');
  const row = quickBar.match(/\.floatingMenu\s*\{([^}]+)\}/)?.[1];
  assert.ok(row);
  assert.match(row, /display:\s*flex;/);
  assert.match(row, /flex-wrap:\s*nowrap;/);
  assert.match(row, /width:\s*max-content;/);
  assert.match(quickBar, /@media[^{}]+\{\s*\.floatingMenu\s*\{\s*top:\s*35px;/);
  assert.match(quickBar, /left:\s*50%;/);
  assert.match(quickBar, /transform:\s*translate\(-50%\);/);
});

test('native contact-sheet export waits for loaded thumbnails and avoids WKWebView foreignObject rendering', () => {
  const app = read('app/containers/App.js');
  const worker = read('app/containers/WorkerApp.js');
  const exporter = read('app/utils/saveMoviePrint.js');
  const manifest = JSON.parse(read('package.json'));
  const thumb = read('app/components/Thumb.js');
  assert.equal(manifest.dependencies['html2canvas-pro'], '^2.7.0');
  assert.equal(manifest.dependencies['sanitize-filename'], '^1.6.5');
  assert.equal(manifest.dependencies['scroll-into-view'], '^1.16.2');
  assert.ok(exporter.includes("from 'html2canvas-pro'"));
  assert.ok(exporter.includes('renderHtmlToCanvas(node'));
  assert.ok(app.includes('id="nativeMoviePrintExportStage"'));
  assert.ok(thumb.includes('`data:image/jpeg;base64,${base64}`'));
  assert.ok(!thumb.includes('`data:image/jpeg;base64, ${base64}`'));
  assert.ok(exporter.includes('await waitForImages(node)') || exporter.includes('return waitForImages(node)'));
  assert.ok(exporter.includes('foreignObjectRendering: false'));
  assert.ok(exporter.includes("document.getElementById('nativeMoviePrintExportStage')"));
  assert.match(exporter, /stage\.querySelector\(`#\$\{elementId\}`\)/);
  assert.ok(!exporter.includes('document.getElementById(elementId)'));
  assert.ok(exporter.includes('clonedDocument.getElementById(\'nativeMoviePrintExportStage\')'));
  assert.ok(exporter.includes('canvasToBlob(canvas'));
  assert.ok(worker.includes('instead of an invalid empty data:image URL'));
  assert.ok(worker.includes(': undefined;'));
});

test('native MoviePrint export validates the selected sheet and guards missing media dimensions', () => {
  const app = read('app/containers/App.js');
  const worker = read('app/containers/WorkerApp.js');
  assert.ok(app.includes('const fileSheets = sheetsByFileId && sheetsByFileId[file.id]'));
  assert.ok(app.includes('if (!sheet)'));
  assert.ok(worker.includes('Number.isFinite(originalWidth)'));
  assert.ok(worker.includes('Number.isFinite(originalHeight)'));
  assert.ok(worker.includes('return 640;'));
});

test('native bundle includes the MoviePrint icon, v5.0.3 and Git revision metadata', () => {
  const packageScript = read('scripts/package-native-macos.sh');
  const nativeHost = read('native/MoviePrintNativeHost/Sources/MoviePrintNativeHost/MoviePrintNativeHostApp.swift');
  assert.ok(packageScript.includes('resources/icon.icns'));
  assert.ok(packageScript.includes('CFBundleIconFile'));
  assert.ok(packageScript.includes('<string>5.0.3</string>'));
  assert.ok(packageScript.includes('MoviePrintGitCommit'));
  assert.ok(nativeHost.includes('applicationVersion: "v5.0.3"'));
  assert.ok(nativeHost.includes('"buildCommit"'));
});

test('native warnings, errors and uncaught exceptions are written to the user Library log accessible from Help', () => {
  const logger = read('app/utils/logger.js');
  const errorBoundary = read('app/components/ErrorBoundary.js');
  const nativeHost = read('native/MoviePrintNativeHost/Sources/MoviePrintNativeHost/MoviePrintNativeHostApp.swift');
  const packageScript = read('scripts/package-native-macos.sh');
  assert.ok(logger.includes("level === 'warn' || level === 'error'"));
  assert.ok(logger.includes('return runtime.log(level'));
  assert.ok(errorBoundary.includes("addEventListener('error'"));
  assert.ok(errorBoundary.includes("addEventListener('unhandledrejection'"));
  assert.ok(errorBoundary.includes('info && info.componentStack'));
  assert.ok(errorBoundary.includes('this.diagnosticLogPromise'));
  assert.ok(errorBoundary.includes('MoviePrint-Error.log'));
  assert.ok(nativeHost.includes('MoviePrint-Error.log'));
  assert.ok(packageScript.includes('NSDesktopFolderUsageDescription'));
  assert.ok(!packageScript.includes('diagnostic logs on your Desktop'));
  assert.ok(errorBoundary.includes('Help → Show Logs in Finder'));
  assert.ok(nativeHost.includes('for: .libraryDirectory, in: .userDomainMask'));
  assert.ok(nativeHost.includes('library.appending(path: "Logs/MoviePrint"'));
  assert.ok(nativeHost.includes('let logURL = try diagnosticLogDirectory().appendingPathComponent("MoviePrint-Error.log"'));
  const help = nativeHost.split('CommandGroup(replacing: .help)')[1].split('Button("Development")')[0];
  assert.ok(help.includes('Button("Show Logs in Finder")'));
  assert.ok(help.includes('let directory = try diagnosticLogDirectory()'));
  assert.ok(help.includes('NSWorkspace.shared.open(directory)'));
  assert.ok(nativeHost.includes('FileHandle(forWritingTo: logURL)'));
  assert.ok(nativeHost.includes('try handle.write(contentsOf: Data(entry.utf8))'));
  assert.ok(nativeHost.includes('message)\\n"'));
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


test('native bridge adapter methods all have matching Swift handlers', () => {
  const adapter = read('app/utils/runtimeAdapter.js');
  const nativeHost = read('native/MoviePrintNativeHost/Sources/MoviePrintNativeHost/MoviePrintNativeHostApp.swift');
  const adapterMethods = [...adapter.matchAll(/bridge\.request\(\s*['"]([^'"]+)['"]/g)]
    .map(match => match[1]);
  const nativeHandlers = [...nativeHost.matchAll(/case\s+"([a-z]+\.[^"]+)"/g)]
    .map(match => match[1]);
  assert.ok(adapterMethods.length > 0, 'native adapter must declare bridge methods');
  assert.equal(new Set(adapterMethods).size, adapterMethods.length, 'native adapter methods must be unique');
  assert.deepEqual(
    [...new Set(adapterMethods)].sort(),
    [...new Set(nativeHandlers)].sort(),
    'JavaScript runtime adapter and Swift host must expose exactly the same request methods',
  );
  assert.ok(!nativeHandlers.includes('app.emitEvent'), 'renderer-owned events must not use a Swift round-trip');
});



test('native detection chart uses the React 19-compatible Chart.js v4/v6 APIs', () => {
  const manifest = JSON.parse(read('package.json'));
  const app = read('app/containers/App.js');
  assert.equal(manifest.dependencies['chart.js'], '^4.6.4');
  assert.equal(manifest.dependencies['react-chartjs-2'], '^6.0.2');
  assert.ok(app.includes("import { Line } from 'react-chartjs-2';"));
  assert.ok(app.includes("Chart as ChartJS"));
  assert.ok(app.includes('ChartJS.register('));
  for (const component of [
    'CategoryScale',
    'LinearScale',
    'PointElement',
    'LineElement',
    'LineController',
    'Tooltip',
    'Legend',
  ]) {
    assert.ok(app.includes(component), component + ' must be registered for the line chart');
  }
  assert.ok(app.includes('ChartJS.defaults.animation = false;'));
  assert.ok(!app.includes('defaults.global.animation'));
  assert.ok(!app.includes('responsiveAnimationDuration'));
  assert.ok(app.includes('<Line'));
  assert.ok(app.includes('data={this.state.chartData}'));
});


test('stable React utility and interaction packages are kept on current compatible releases', () => {
  const dependencies = JSON.parse(read('package.json')).dependencies;
  assert.equal(dependencies['core-js'], '^3.52.0');
  assert.equal(dependencies.lodash, '^4.18.1');
  assert.equal(dependencies['react-color'], 'npm:@antonlimar/react-color@^3.0.10');
  const settings = read('app/containers/SettingsList.js');
  assert.ok(settings.includes("import { Checkboard, SketchPicker } from 'react-color';"));
  assert.ok(!settings.includes('react-color/lib/components/common'));
  assert.equal(dependencies['react-draggable'], undefined);
});


test('native renderer removes unused React Router and connected-history plumbing', () => {
  const manifest = JSON.parse(read('package.json'));
  const entry = read('app/index.js');
  const root = read('app/containers/Root.js');
  const configureStore = read('app/store/configureStore.js');
  const devStore = read('app/store/configureStore.dev.js');
  const prodStore = read('app/store/configureStore.prod.js');

  for (const dependency of ['connected-react-router', 'history', 'react-router', 'react-router-dom']) {
    assert.equal(manifest.dependencies[dependency], undefined, dependency + ' should not remain as an unused runtime dependency');
  }
  assert.ok(!entry.includes('history'));
  assert.ok(!root.includes('history'));
  assert.ok(!configureStore.includes('history'));
  for (const source of [devStore, prodStore]) {
    assert.ok(!source.includes('connected-react-router'));
    assert.ok(!source.includes('routerMiddleware'));
    assert.ok(!source.includes('createHashHistory'));
  }
  assert.ok(devStore.includes('applyMiddleware(...middleware)'));
  assert.ok(prodStore.includes('applyMiddleware(thunk)'));
});


test('MoviePrint Dropzone adapter uses react-dropzone 20 and preserves the existing component contract', () => {
  const manifest = JSON.parse(read('package.json'));
  const app = read('app/containers/App.js');
  const adapter = read('app/components/MoviePrintDropzone.js');
  assert.equal(manifest.dependencies['react-dropzone'], '^20.2.3');
  assert.ok(app.includes("import MoviePrintDropzone from '../components/MoviePrintDropzone';"));
  assert.ok(app.includes('<MoviePrintDropzone'));
  assert.ok(app.includes('</MoviePrintDropzone>'));
  assert.ok(app.includes("'video/*': []"));
  assert.ok(app.includes("'application/octet-stream': ['.divx', '.mkv', '.ogg', '.vob']"));
  assert.ok(adapter.includes("from 'react-dropzone'"));
  assert.ok(adapter.includes('useDropzone({'));
  assert.ok(adapter.includes('useImperativeHandle(ref, () => ({ open })'));
  assert.ok(adapter.includes('getRootProps: getMoviePrintRootProps'));
  assert.ok(adapter.includes('getInputProps'));
  assert.ok(adapter.includes('isDragAccept'));
  assert.ok(adapter.includes('isDragReject'));
  for (const prop of ['noClick', 'noKeyboard', 'onDrop', 'onDragEnter', 'onDragLeave']) {
    assert.ok(adapter.includes(prop), prop + ' must be forwarded into useDropzone');
  }
});

test('native macOS file drops retain real filesystem paths independently of browser File objects', () => {
  const nativeHost = read('native/MoviePrintNativeHost/Sources/MoviePrintNativeHost/MoviePrintNativeHostApp.swift');
  const app = read('app/containers/App.js');
  const actions = read('app/actions/index.js');
  assert.ok(nativeHost.includes('"path": url.path'));
  assert.ok(nativeHost.includes('handleDroppedFiles(urls)'));
  assert.ok(nativeHost.includes('emit(event: "native-files-dropped", arguments: [descriptors])'));
  assert.ok(app.includes("platformRuntime.subscribe('native-files-dropped'"));
  assert.ok(app.includes('this.onDrop(Array.isArray(files) ? files : [])'));
  assert.ok(actions.includes('path: files[key].path'));
});


test('notification UI uses React Toastify 11 while preserving MoviePrint toast controls', () => {
  const manifest = JSON.parse(read('package.json'));
  const app = read('app/containers/App.js');
  const globalCss = read('app/app.global.css');
  const popupCss = read('app/components/Popup.css');
  assert.equal(manifest.dependencies['react-toastify'], '^11.2.0');
  assert.ok(app.includes("import { Zoom, ToastContainer, toast } from 'react-toastify';"));
  assert.ok(app.includes('toast.update('));
  assert.ok(app.includes('toast.dismiss('));
  assert.ok(app.includes('progress: progressBarPercentage / 100.0'));
  assert.ok(app.includes('render: message'));
  assert.ok(app.includes('toastId'));
  assert.ok(app.includes('transition={Zoom}'));
  assert.ok(app.includes('progressClassName={stylesPop.toastProgress}'));
  assert.ok(app.includes('hideProgressBar'));
  assert.ok(!globalCss.includes('react-toastify/dist/ReactToastify'));
  for (const className of ['toast', 'toastInfo', 'toastSuccess', 'toastError', 'toastProgress']) {
    assert.ok(popupCss.includes('.' + className), className + ' style must remain available');
  }
});


test('IndexedDB migration uses current Dexie 4 APIs without changing the existing database schema', () => {
  const manifest = JSON.parse(read('package.json'));
  const db = read('app/utils/db.js');
  const indexedDbUtils = read('app/utils/utilsForIndexedDB.js');
  assert.equal(manifest.dependencies.dexie, '^4.4.7');
  assert.ok(db.includes("new Dexie('ImageDatabase')"));
  assert.ok(db.includes('imageDB.version(1).stores({'));
  assert.ok(db.includes("frameList: '&frameId, fileId, frameNumber, [fileId+frameNumber]'"));
  assert.ok(db.includes('imageDB.frameList.mapToClass(FileObject)'));
  assert.ok(!db.includes('.defineClass('));
  assert.ok(indexedDbUtils.includes(".transaction('rw', imageDB.frameList"));
  assert.ok(indexedDbUtils.includes(".transaction('r', imageDB.frameList"));
  assert.ok(indexedDbUtils.includes('imageDB.frameList.put('));
  assert.ok(indexedDbUtils.includes('imageDB.frameList.toArray()'));
});


test('Redux core, React bindings and thunk middleware use the current compatible major versions', () => {
  const dependencies = JSON.parse(read('package.json')).dependencies;
  const devStore = read('app/store/configureStore.dev.js');
  const prodStore = read('app/store/configureStore.prod.js');
  const reducers = read('app/reducers/index.js');
  const entry = read('app/index.js');

  assert.equal(dependencies.redux, '^5.0.1');
  assert.equal(dependencies['react-redux'], '^9.3.3');
  assert.equal(dependencies['redux-thunk'], '^3.1.0');
  assert.equal(dependencies['redux-undo'], '^1.1.0');
  for (const source of [devStore, prodStore]) {
    assert.ok(source.includes("import { thunk } from 'redux-thunk';"));
    assert.ok(!source.includes("import thunk from 'redux-thunk';"));
    assert.ok(source.includes('applyMiddleware'));
  }
  assert.ok(reducers.includes("import { combineReducers } from 'redux';"));
  assert.ok(reducers.includes("import undoable, { excludeAction, groupByActionTypes } from 'redux-undo';"));
  assert.ok(reducers.includes('limit: UNDO_STEPS_LIMIT'));
  assert.ok(entry.includes('UndoActionCreators.undo()'));
  assert.ok(entry.includes('UndoActionCreators.redo()'));
});


test('settings and floating-menu sliders use current rc-component slider and tooltip APIs', () => {
  const dependencies = JSON.parse(read('package.json')).dependencies;
  const settings = read('app/containers/SettingsList.js');
  const floatingMenu = read('app/components/FloatingMenu.js');
  const globalCss = read('app/app.global.css');

  assert.equal(dependencies['@rc-component/slider'], '^1.2.1');
  assert.equal(dependencies['@rc-component/tooltip'], '^1.5.2');
  assert.equal(dependencies['rc-slider'], undefined);
  assert.equal(dependencies['rc-tooltip'], undefined);
  for (const source of [settings, floatingMenu]) {
    assert.ok(source.includes("import Slider from '@rc-component/slider';"));
    assert.ok(source.includes("import Tooltip from '@rc-component/tooltip';"));
    assert.ok(source.includes('handleRender={renderSliderHandle}'));
    assert.ok(source.includes('overlay={value}'));
    assert.ok(source.includes('prefixCls="rc-tooltip"'));
    assert.ok(source.includes("trigger={['hover']}"));
    assert.ok(source.includes('destroyOnHidden'));
    assert.doesNotMatch(source, /<Tooltip\b[^>]*\svisible\b/);
    assert.ok(source.includes('placement="top"'));
    assert.ok(!source.includes('createSliderWithTooltip'));
    assert.ok(!source.includes('handle={handle}'));
    assert.ok(!source.includes("from 'rc-slider'"));
    assert.ok(!source.includes("from 'rc-tooltip'"));
  }
  assert.match(settings, />\s*Advanced\s*</);
  assert.doesNotMatch(settings, />\s*Experimental\s*</);
  assert.ok(settings.includes('<Slider {...props} handleRender={renderSliderHandle} />'));
  assert.ok(floatingMenu.includes('<Slider {...props} handleRender={renderSliderHandle} />'));
  assert.ok(floatingMenu.includes('<Slider {...props} range handleRender={renderSliderHandle} />'));
  assert.equal((floatingMenu.match(/<RangeWithTooltip/g) || []).length, 4);
  assert.equal((floatingMenu.match(/onChangeComplete=/g) || []).length, 5);
  for (const dataTestId of [
    'columnCountSlider',
    'rowCountSlider',
    'minutesPerRowSlider',
    'sceneWidthRatioSlider',
    'minSceneWidthSlider',
    'frameinfoScaleSlider',
    'frameinfoMarginSlider',
    'outputJpgQualitySlider',
    'thumbJpgQualitySlider',
    'faceConfidenceThresholdSlider',
    'faceSizeThresholdSlider',
  ]) {
    assert.ok(settings.includes(dataTestId), dataTestId + ' must remain wired');
  }
  for (const dataTestId of [
    'faceCountRangeSlider',
    'ageRangeSlider',
    'faceOccurrenceRangeSlider',
    'sizeRangeSlider',
    'faceUniquenessThresholdSlider',
  ]) {
    assert.ok(floatingMenu.includes(dataTestId), dataTestId + ' must remain wired');
  }
  assert.ok(globalCss.includes("@rc-component/slider/assets/index.css"));
  assert.ok(globalCss.includes("@rc-component/tooltip/assets/bootstrap_white.css"));
  assert.ok(globalCss.includes('.rc-tooltip {'));
  assert.ok(!globalCss.includes("rc-slider/assets/index.css"));
});


test('UUID and semantic-version comparison use current ESM-compatible utility releases', () => {
  const dependencies = JSON.parse(read('package.json')).dependencies;
  const app = read('app/containers/App.js');
  const thumbGrid = read('app/components/ThumbGrid.js');
  const worker = read('app/containers/WorkerApp.js');

  assert.equal(dependencies.uuid, '^14.0.3');
  assert.equal(dependencies['compare-versions'], '^6.1.1');
  for (const source of [app, thumbGrid, worker]) {
    assert.ok(source.includes("import { v4 as uuidV4 } from 'uuid';"));
    assert.ok(source.includes('uuidV4()'));
  }
  assert.ok(app.includes("import { compareVersions } from 'compare-versions';"));
  assert.ok(app.includes('compareVersions(latestVersion, installedVersion)'));
  assert.ok(!app.includes("import compareVersions from 'compare-versions';"));
});


test('build-only dependencies are not shipped with the renderer runtime', () => {
  const manifest = JSON.parse(read('package.json'));
  const includeInDist = read('scripts/includeInDist.js');
  assert.equal(manifest.dependencies.dotenv, undefined);
  assert.equal(manifest.dependencies.ajv, undefined);
  assert.equal(manifest.dependencies.shelljs, undefined);
  assert.equal(manifest.devDependencies.shelljs, '^0.10.0');
  assert.equal(manifest.devDependencies['cross-env'], '^10.1.0');
  assert.equal(manifest.devDependencies.chalk, undefined);
  assert.equal(manifest.devDependencies['fbjs-scripts'], undefined);
  assert.ok(!read('internals/scripts/CheckNodeEnv.js').includes("from 'chalk'"));
  assert.equal(manifest.dependencies['semantic-ui-css'], '^2.5.0');
  assert.ok(includeInDist.includes("require('shelljs')"));
  assert.ok(includeInDist.includes('shell.cp('));
  assert.equal(manifest.dependencies['semantic-ui-react'], 'npm:react-fomantic-ui@^3.0.2');
});


test('Babel uses current standard presets and no unused proposal syntax plugins', () => {
  const manifest = JSON.parse(read('package.json'));
  const config = read('babel.config.js');
  const copyScript = read('scripts/includeInDist.js');

  assert.equal(manifest.devDependencies['@babel/core'], '^7.29.21');
  assert.equal(manifest.devDependencies['@babel/preset-env'], '^7.29.20');
  assert.equal(manifest.devDependencies['@babel/preset-flow'], '^7.29.17');
  assert.equal(manifest.devDependencies['@babel/preset-react'], '^7.29.17');
  assert.equal(manifest.devDependencies['@babel/plugin-transform-class-properties'], '^7.29.17');
  assert.equal(manifest.devDependencies['@babel/plugin-transform-react-constant-elements'], '^7.29.17');
  assert.equal(manifest.devDependencies['@babel/plugin-transform-react-inline-elements'], undefined);

  assert.ok(config.includes("require('@babel/preset-env')"));
  assert.ok(config.includes("require('@babel/preset-flow')"));
  assert.ok(config.includes("require('@babel/preset-react')"));
  assert.ok(config.includes("require('@babel/plugin-transform-class-properties')"));
  assert.ok(config.includes('setPublicClassFields: true'));
  assert.ok(config.includes('productionPlugins'));
  for (const dependency of [
    '@babel/plugin-proposal-class-properties',
    '@babel/plugin-proposal-decorators',
    '@babel/plugin-proposal-do-expressions',
    '@babel/plugin-proposal-export-default-from',
    '@babel/plugin-proposal-export-namespace-from',
    '@babel/plugin-proposal-function-bind',
    '@babel/plugin-proposal-function-sent',
    '@babel/plugin-proposal-json-strings',
    '@babel/plugin-proposal-logical-assignment-operators',
    '@babel/plugin-proposal-nullish-coalescing-operator',
    '@babel/plugin-proposal-numeric-separator',
    '@babel/plugin-proposal-optional-chaining',
    '@babel/plugin-proposal-pipeline-operator',
    '@babel/plugin-proposal-throw-expressions',
    '@babel/plugin-syntax-dynamic-import',
    '@babel/plugin-syntax-import-meta',
    '@babel/register',
    'babel-core'
  ]) {
    assert.equal(manifest.devDependencies[dependency], undefined, dependency + ' should be retired');
    assert.ok(!config.includes(dependency), dependency + ' must not be loaded by Babel');
  }

  assert.equal(manifest.scripts.includeInDist, 'node scripts/includeInDist.js');
  assert.ok(copyScript.includes("require('node:path')"));
  assert.ok(copyScript.includes("require('shelljs')"));
  assert.ok(!copyScript.includes('import path'));
  assert.ok(!copyScript.includes('@babel/register'));
});


test('browser face analysis pins the latest compatible face-api.js 0.22 release and keeps the existing model pipeline', () => {
  const appManifest = JSON.parse(read('app/package.json'));
  const scanner = read('app/utils/nativeFaceDetection.js');

  assert.equal(appManifest.dependencies['face-api.js'], '^0.22.2');
  for (const model of [
    'ssdMobilenetv1',
    'faceLandmark68Net',
    'ageGenderNet',
    'faceRecognitionNet',
  ]) {
    assert.ok(scanner.includes('faceApi.nets.' + model), model + ' must remain loaded');
  }
  assert.ok(scanner.includes('network.loadFromUri(weightsUri)'));
  assert.ok(scanner.includes('faceApi.detectAllFaces'));
});


test('stylesheet tooling uses Stylelint 18, the current standard config, and SCSS custom syntax', () => {
  const manifest = JSON.parse(read('package.json'));
  const config = read('.stylelintrc');
  assert.equal(manifest.devDependencies.stylelint, '^18.3.0');
  assert.equal(manifest.devDependencies['stylelint-config-standard'], '^41.1.0');
  assert.equal(manifest.devDependencies['postcss-scss'], '^4.0.9');
  assert.ok(config.includes('"stylelint-config-standard"'));
  assert.ok(manifest.scripts['lint-styles'].includes('--custom-syntax postcss-scss'));
  assert.ok(manifest.scripts['lint-styles'].includes("'**/*.{css,scss}'"));
  assert.ok(!manifest.scripts['lint-styles'].includes('--syntax scss'));
});


test('Flow 0.340 uses current configuration and repository-maintained libdefs', () => {
  const manifest = JSON.parse(read('package.json'));
  const config = read('.flowconfig');
  assert.equal(manifest.devDependencies['flow-bin'], '^0.340.0');
  assert.equal(manifest.scripts['flow-check'], 'flow check --show-all-errors');
  assert.ok(!config.includes('suppress_comment='));
  assert.ok(config.includes('include_warnings=true'));
  assert.ok(!config.includes('[lints]'));
  assert.ok(!config.includes('missing-local-annot='));
  assert.ok(!config.includes('esproposal.'));
  const ignoredPaths = config.split(/\r?\n/);
  assert.ok(!ignoredPaths.includes('node_modules/**'));
  assert.ok(ignoredPaths.includes('app/node_modules/**'));
  
  assert.ok(!config.includes('flow-typed/npm/**'));
  assert.ok(!config.includes('flow-typed/environments/**'));
});

test('Flow loads generated flow-typed definitions instead of ignoring them', () => {
  const config = read('.flowconfig');
  assert.ok(config.includes('[libs]\nflow-typed/'));
  assert.ok(!config.includes('[lints]'));
  assert.ok(!config.includes('missing-local-annot='));
  assert.ok(!config.includes('flow-typed/npm/**'));
  assert.ok(!config.includes('flow-typed/environments/**'));
});

test('native renderer is transpiled for the Safari version bundled with macOS 14 WKWebView', () => {
  const babel = read('babel.config.js');
  const workflow = read('.github/workflows/native-arm64.yml');
  const packageScript = read('scripts/package-native-macos.sh');
  assert.ok(!babel.includes('MOVIEPRINT_NATIVE_BUILD'), 'the renderer target must not depend on an Electron/native build flag');
  assert.ok(babel.includes("{ safari: '17' }"));
  assert.ok(babel.includes("targets: { safari: '17' }"));
  assert.ok(babel.includes('setPublicClassFields: true'));
  assert.ok(babel.includes("require('@babel/plugin-transform-class-properties')"));
  assert.ok(!babel.includes("require('electron/package.json')"));
  assert.ok(workflow.includes("MOVIEPRINT_NATIVE_BUILD: '1'"));
  assert.ok(packageScript.includes('MOVIEPRINT_NATIVE_BUILD=1 yarn build-renderer-native'));
});



test('native application manifests and active renderer contain no Electron runtime', () => {
  const rootManifest = JSON.parse(read('package.json'));
  const appManifest = JSON.parse(read('app/package.json'));
  for (const manifest of [rootManifest, appManifest]) {
    for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
      assert.ok(!Object.keys(manifest[section] || {}).some(name => /^electron(?:-|$)/i.test(name)));
    }
  }
  assert.ok(!read('app/utils/runtimeAdapter.js').includes('createElectronRuntimeAdapter'));
  assert.ok(!read('app/utils/logger.js').includes('electron-log'));
  assert.ok(!read('app/containers/App.js').includes("window.require('electron')"));
  assert.ok(!read('app/containers/WorkerApp.js').includes("window.require('electron')"));
  assert.ok(!read('app/components/VideoPlayer.js').includes("window.require('opencv4nodejs')"));
  assert.ok(!read('app/components/Scrub.js').includes("window.require('opencv4nodejs')"));
  for (const path of [
    'app/actions/index.js',
    'app/components/ErrorBoundary.js',
    'app/store/localStorage.js',
    'app/utils/constants.js',
    'app/utils/saveMoviePrint.js',
    'app/utils/saveThumb.js',
    'app/utils/utils.js',
  ]) {
    const source = read(path);
    assert.ok(!source.includes('window.require'), path + ' must not use a Node/Electron bridge');
    assert.ok(!source.includes('ipcRenderer'), path + ' must not use Electron IPC');
    assert.ok(!source.includes('better-sqlite3'), path + ' must not use Node SQLite');
  }

  assert.ok(!read('package.json').includes('electron-builder'));
  assert.ok(!read('yarn.lock').includes('electron-builder@'));
  assert.ok(!read('yarn.lock').includes('electron@7.1.11'));
});

test('native macOS menus preserve MoviePrint undo, view, help and reset commands', () => {
  const nativeHost = read('native/MoviePrintNativeHost/Sources/MoviePrintNativeHost/MoviePrintNativeHostApp.swift');
  const app = read('app/index.js');
  assert.ok(nativeHost.includes('CommandGroup(replacing: .newItem) {}'));
  assert.ok(nativeHost.includes('Button("Main window")'));
  assert.ok(nativeHost.includes('CommandGroup(replacing: .undoRedo)'));
  assert.ok(nativeHost.includes('CommandMenu("View")'));
  assert.ok(nativeHost.includes('Button("Fit MoviePrint")'));
  assert.ok(nativeHost.includes('Button("Zoom In")'));
  assert.ok(nativeHost.includes('Button("Zoom Out")'));
  assert.ok(nativeHost.includes('Button("Reset application")'));
  assert.ok(nativeHost.includes('WKWebsiteDataStore.allWebsiteDataTypes()'));
  assert.ok(nativeHost.includes('https://movieprint.org/help/'));
  assert.ok(nativeHost.includes('https://movieprint.org/credits/'));
  assert.ok(nativeHost.includes('emit(event: command)'));
  assert.ok(nativeHost.includes('emit(event: "send-zoom-level", arguments: [command])'));
  assert.ok(app.includes("platformRuntime.subscribe('undo'"));
  assert.ok(app.includes("platformRuntime.subscribe('redo'"));
});


test('the renderer uses one native bridge implementation', () => {
  const findImports = directory => readdirSync(new URL(`../${directory}/`, import.meta.url), { withFileTypes: true })
    .flatMap(entry => {
      const relativePath = `${directory}/${entry.name}`;
      if (entry.isDirectory()) return findImports(relativePath);
      if (!/\.jsx?$/.test(entry.name) || entry.name.endsWith('.test.js')) return [];
      const source = read(relativePath);
      return /(?:from\s+|require\()(['"])[^'"]*nativeBridge(?:\.js)?\1/.test(source)
        ? [relativePath]
        : [];
    });
  assert.equal(existsSync(new URL('../app/utils/nativeBridge.js', import.meta.url)), false);
  assert.equal(existsSync(new URL('../app/utils/nativeBridge.test.js', import.meta.url)), false);
  assert.deepEqual(findImports('app'), [], 'production code must use the single runtimeAdapter bridge');
});

test('native Finder drag-and-drop preserves the original MoviePrint dropzone flow', () => {
  const nativeHost = read('native/MoviePrintNativeHost/Sources/MoviePrintNativeHost/MoviePrintNativeHostApp.swift');
  const app = read('app/containers/App.js');
  assert.ok(nativeHost.includes('final class MoviePrintDropWebView: WKWebView'));
  assert.ok(nativeHost.includes('registerForDraggedTypes([.fileURL])'));
  assert.ok(nativeHost.includes('handleDroppedFiles(_ urls: [URL])'));
  assert.ok(nativeHost.includes('emit(event: "native-files-dropped"'));
  assert.ok(app.includes("platformRuntime.subscribe('native-files-dropped'"));
  assert.ok(app.includes('this.onDrop(Array.isArray(files) ? files : [])'));
  assert.ok(app.includes("platformRuntime.subscribe('native-files-drag-entered'"));
  assert.ok(app.includes("platformRuntime.subscribe('native-files-drag-exited'"));
});


test('unsupported video containers use a bundled LGPL FFmpeg fallback', () => {
  const mediaEngine = read('native/MoviePrintNativeHost/Sources/MoviePrintCore/MoviePrintMediaEngine.swift');
  const ffmpegProxy = read('native/MoviePrintNativeHost/Sources/MoviePrintCore/MoviePrintFFmpegProxy.swift');
  const ffmpegBuild = read('scripts/fetch-ffmpeg-macos-arm64.sh');
  const workflow = read('.github/workflows/native-arm64.yml');
  const packageScript = read('scripts/package-native-macos.sh');
  const nativeHost = read('native/MoviePrintNativeHost/Sources/MoviePrintNativeHost/MoviePrintNativeHostApp.swift');
  const integrationTests = read('native/MoviePrintNativeHost/Tests/MoviePrintCoreTests/MoviePrintMediaEngineIntegrationTests.swift');

  assert.ok(mediaEngine.includes('MoviePrintFFmpegProxy.requiresProxy(for: sourceURL)'));
  assert.ok(mediaEngine.includes('forceTranscode: true'));
  assert.ok(ffmpegProxy.includes('"h264_videotoolbox"'));
  assert.ok(ffmpegProxy.includes('"matroska"') === false, 'container selection stays in the source-format policy');
  assert.ok(ffmpegBuild.includes('EXPECTED_SHA256='));
  assert.ok(ffmpegBuild.includes('--enable-gpl'));
  assert.ok(ffmpegBuild.includes('--enable-nonfree'));
  assert.ok(workflow.includes('Test native core and package Apple Silicon app'));
  assert.ok(!workflow.includes('swift-tests:'), 'native tests and packaging must use one macOS runner');
  assert.ok(workflow.includes('runs-on: macos-26'), 'native validation and packaging must use an Apple Silicon runner');
  assert.ok(!workflow.includes('macos-26-intel'));
  assert.ok(!workflow.includes('x86_64'));
  assert.ok(workflow.includes('test "$(uname -m)" = "arm64"'));
  assert.ok(workflow.includes('MOVIEPRINT_FFMPEG_PATH="$PWD/ffmpeg-dist/ffmpeg" swift test'));
  assert.ok(workflow.includes('Create legacy-container integration fixtures with native ARM64 FFmpeg'));
  assert.ok(!workflow.includes('brew install ffmpeg'));
  const swiftHostJob = workflow.slice(workflow.indexOf('  swift-host:'));
  const dependencyCommitJob = workflow.slice(workflow.indexOf('  commit-compatible-dependencies:'));
  assert.ok(swiftHostJob.includes('needs: [renderer-browser, renderer-tests]'));
  assert.ok(swiftHostJob.includes('Run native Swift tests on Apple Silicon'));
  assert.ok(swiftHostJob.includes('Build the native host on Apple Silicon'));
  assert.ok(swiftHostJob.indexOf('swift test --package-path') < swiftHostJob.indexOf('Build the native host on Apple Silicon'));
  assert.ok(swiftHostJob.includes('lipo -archs release/MoviePrint.app/Contents/Resources/ffmpeg/ffmpeg'));
  assert.ok(dependencyCommitJob.includes('needs: [renderer-browser]'));
  assert.ok(dependencyCommitJob.includes("if: always() && needs.renderer-browser.result != 'cancelled'"));
  assert.ok(workflow.includes('run: bash scripts/fetch-ffmpeg-macos-arm64.sh ffmpeg-dist'));
  assert.ok(packageScript.includes('Contents/Resources/ffmpeg/ffmpeg'));
  assert.ok(packageScript.includes('licenses'));
  assert.ok(nativeHost.includes('MoviePrintFFmpegProxy.clearCache()'));
  assert.ok(integrationTests.includes('testFFmpegFallbackOpensAndReadsMatroskaVideo'));
  assert.ok(integrationTests.includes('testFFmpegCanTranscodeMatroskaToAVFoundationCompatibleVideo'));
});


test('native movie import does not open the same media session twice', () => {
  const app = read('app/containers/App.js');
  assert.ok(app.includes('!filesToLoad.some(item => item.id === file.id)'));
  assert.ok(app.includes('this.loadNativeMovie(firstFile.id, firstFile.path, firstFile.posterFrameId)'));
});


test('native startup restores missing thumbnails without changing saved project state', () => {
  const app = read('app/containers/App.js');
  const pipeline = read('app/utils/nativeThumbnailPipeline.js');
  const tests = read('scripts/test-native-thumbnails.mjs');
  assert.ok(app.includes('this.loadNativeCachedObjectUrls()'));
  assert.ok(app.includes('this.restoreNativeThumbnailCache()'));
  assert.ok(app.includes('onlyMissing: true'));
  assert.ok(app.includes('currentFileId: activeId'));
  assert.ok(app.includes('playerVisible={visibilitySettings.defaultView === VIEW.PLAYERVIEW}'));
  assert.ok(app.includes('if (!isCurrent()) return undefined;'));
  assert.ok(app.indexOf('platformRuntime.openMediaSession(file.id, file.path)') < app.indexOf('this.loadNativeCachedObjectUrls()'));
  assert.ok(!app.includes("frameList.orderBy('frameId').offset("));
  assert.ok(pipeline.includes('frameList.toCollection().primaryKeys()'));
  assert.ok(pipeline.includes('existingFrameIds.has(thumb.frameId)'));
  assert.ok(tests.includes('only-missing recapture preserves existing WebKit cache rows'));
  assert.ok(tests.includes('avoids opening a movie when all its thumbnails are cached'));
});


test('native HTML5 playback uses an authorised range-capable stream rather than a filesystem URL', () => {
  const videoPlayer = read('app/components/VideoPlayer.js');
  const runtimeAdapter = read('app/utils/runtimeAdapter.js');
  const nativeHost = read('native/MoviePrintNativeHost/Sources/MoviePrintNativeHost/MoviePrintNativeHostApp.swift');
  const schemeHandler = read('native/MoviePrintNativeHost/Sources/MoviePrintNativeHost/MoviePrintVideoSchemeHandler.swift');
  const byteRange = read('native/MoviePrintNativeHost/Sources/MoviePrintCore/MoviePrintByteRange.swift');
  assert.ok(videoPlayer.includes('platformRuntime.playbackURL(file.id, path)'));
  assert.ok(videoPlayer.includes('src={useNativeHTML5Source'));
  assert.ok(runtimeAdapter.includes("bridge.request('media.playbackURL'"));
  assert.ok(nativeHost.includes('case "media.playbackURL"'));
  assert.ok(nativeHost.includes('setURLSchemeHandler(videoSchemeHandler, forURLScheme: "movieprint-video")'));
  assert.ok(schemeHandler.includes('WKURLSchemeHandler'));
  assert.ok(schemeHandler.includes('Content-Range'));
  assert.ok(schemeHandler.includes('MoviePrintByteRange.parse'));
  assert.ok(byteRange.includes('suffixLength'));
});


test('native player invalidates stale load state when preparing or hiding a new stream', () => {
  const videoPlayer = read('app/components/VideoPlayer.js');
  const mediaEngine = read('native/MoviePrintNativeHost/Sources/MoviePrintCore/MoviePrintMediaEngine.swift');
  const integrationTests = read('native/MoviePrintNativeHost/Tests/MoviePrintCoreTests/MoviePrintMediaEngineIntegrationTests.swift');
  assert.ok(videoPlayer.includes('nativePlaybackLoading: true,\n      nativePlaybackError: undefined,\n      loadVideo: false'));
  assert.ok(videoPlayer.includes('nativePlaybackError: undefined,\n          loadVideo: false'));
  assert.ok(mediaEngine.includes('let sourceURL: URL'));
  assert.ok(mediaEngine.includes('session.sourceURL != requestedSourceURL'));
  assert.ok(integrationTests.includes('replacement movie must not return'));
});

test('native contact-sheet export no longer contains the unbundled Electron worker fallback', () => {
  const worker = read('app/containers/WorkerApp.js');
  assert.ok(!worker.includes('ipcRenderer'));
  assert.ok(!worker.includes('getBase64Object'));
  assert.ok(worker.includes('requires the native macOS host'));
  assert.ok(worker.includes('platformRuntime.readMediaFrames'));
});

test('native UI has no Electron webview or feedback preload path', () => {
  const app = read('app/containers/App.js');
  const header = read('app/components/HeaderComponent.js');
  assert.ok(!app.includes('<webview'));
  assert.ok(!app.includes('webViewPreload.js'));
  assert.ok(!app.includes('ipc-message'));
  assert.ok(header.includes('onOpenFeedbackForm'));
  assert.ok(app.includes("mailto:lighscan.mm@gmail.com"));
});

test('native-only source tree excludes retired Electron worker entry points', () => {
  for (const name of ['worker.html', 'worker_opencv.html', 'worker_database.html', 'worker_printPDF.html']) {
    assert.equal(existsSync(new URL('../app/' + name, import.meta.url)), false, name + ' must not be shipped');
  }
});

test('the repository test command runs the native regression suites without Electron or Jest', () => {
  const manifest = JSON.parse(read('package.json'));
  assert.ok(manifest.scripts.test.startsWith('node --experimental-default-type=module --test'));
  for (const suite of [
    'scripts/test-runtime-paths.mjs',
    'scripts/test-native-runtime.mjs',
    'scripts/test-native-thumbnails.mjs',
    'scripts/test-native-export.mjs',
    'scripts/test-native-faces.mjs',
    'scripts/test-native-ui-contracts.mjs',
  ]) {
    assert.ok(manifest.scripts.test.includes(suite), 'Missing test suite: ' + suite);
  }
  assert.equal(manifest.jest, undefined);
  for (const dependency of ['babel-jest', 'enzyme', 'enzyme-adapter-react-16', 'enzyme-to-json', 'jest', 'react-test-renderer', 'sinon']) {
    assert.equal(manifest.devDependencies?.[dependency], undefined, dependency + ' should not remain in the native-only test stack');
    assert.equal(manifest.dependencies?.[dependency], undefined, dependency + ' should not remain in runtime dependencies');
  }
  assert.equal(existsSync(new URL('../test/e2e/e2e.spec.js', import.meta.url)), false);
  assert.equal(existsSync(new URL('../internals/scripts/CheckBuildsExist.js', import.meta.url)), false);
});

test('native project manifests use current MoviePrint identity and supported tooling', () => {
  const root = JSON.parse(read('package.json'));
  const renderer = JSON.parse(read('app/package.json'));
  for (const [manifest, expectedName] of [[root, 'movieprint-native'], [renderer, 'movieprint-renderer']]) {
    assert.equal(manifest.name, expectedName);
    assert.equal(manifest.version, '5.0.3');
    assert.equal(manifest.productName, undefined);
    assert.equal(manifest.homepage, 'https://github.com/LighScan/MoviePrint');
    assert.equal(manifest.repository.url, 'git+https://github.com/LighScan/MoviePrint.git');
    assert.equal(manifest.bugs.url, 'https://github.com/LighScan/MoviePrint/issues');
  }
  assert.equal(root.engines.node, '>=22.18.0');
  assert.equal(root.packageManager, 'yarn@1.22.22');
  assert.equal(root.devEngines, undefined);
  assert.equal(root.dependencies['redux-thunk'], '^3.1.0');
  assert.equal(root.optionalDependencies?.['redux-thunk'], undefined);
  assert.equal(root.optionalDependencies?.['source-map-support'], undefined);
});

test('native React renderer does not retain retired hot-reload infrastructure', () => {
  const entry = read('app/index.js');
  const root = read('app/containers/Root.js');
  const babel = read('babel.config.js');
  const manifest = JSON.parse(read('package.json'));

  assert.ok(entry.includes('<Root store={store} />'));
  assert.ok(!entry.includes('history={history}'));
  assert.ok(entry.includes("import { createRoot } from 'react-dom/client';"));
  assert.ok(!entry.includes("from 'react-dom';"));
  assert.ok(!entry.includes('ReactDOM.render'));
  assert.ok(root.includes('export default Root;'));
  for (const source of [entry, root, babel]) {
    assert.ok(!source.includes('react-hot-loader'));
    assert.ok(!source.includes('@hot-loader/react-dom'));
    assert.ok(!source.includes('PLAIN_HMR'));
  }
  assert.equal(manifest.dependencies['react-hot-loader'], undefined);
  assert.equal(manifest.dependencies['@hot-loader/react-dom'], undefined);
  assert.equal(manifest.dependencies['@dnd-kit/react'], '^0.5.4');
  assert.equal(manifest.dependencies['react-sortable-hoc'], undefined);
  assert.equal(manifest.dependencies.react, '^19.3.1');
  assert.equal(manifest.dependencies['react-dom'], '^19.3.1');
  assert.equal(manifest.devDependencies.webpack, '^5.114.4');
  assert.equal(manifest.devDependencies['webpack-cli'], '^8.0.0');
});


test('Flow types the scene controls and sortable scene grid state boundary', () => {
  const scene = read('app/components/Scene.js');
  const sceneGrid = read('app/components/SceneGrid.js');
  const scrub = read('app/components/Scrub.js');
  const faces = read('app/components/AllFaces.js');
  const fileListElement = read('app/components/FileListElement.js');
  assert.ok(scene.includes('type SceneProps ='));
  assert.ok(scene.includes('type DragHandleProps ='));
  assert.ok(scene.includes('}: SceneProps): React.Node => {'));
  for (const handler of ['onForwardWithStop', 'onBackWithStop', 'onSelectWithStop', 'onOverWithStop']) {
    assert.ok(scene.includes(`function ${handler}(e: any)`), handler);
  }
  assert.ok(sceneGrid.includes('Component<SceneGridProps, SceneGridState>'));
  assert.ok(scrub.includes('Component<ScrubProps, ScrubState>'));
  assert.ok(scrub.includes('nativePreviewCache: Map<number, any>'));
  assert.ok(scrub.includes('onScrubMouseMoveWithStop = (e: any)'));
  assert.ok(faces.includes('const FaceRect = ({'));
  assert.ok(faces.includes('String(faceExceptForBox.age)'));
  assert.ok(fileListElement.includes('useState<any>({'));
  assert.ok(sceneGrid.includes('constructor(props: SceneGridProps)'));
  assert.ok(sceneGrid.includes('handleSortEnd = (event: any)'));
  assert.ok(sceneGrid.includes('resetHover = (): void =>'));
  assert.ok(sceneGrid.includes('render(): React.Node'));
  assert.ok(!sceneGrid.includes('this.resetHover = this.resetHover.bind(this)'));
});

test('native sortable grids use dnd-kit and preserve MoviePrint reorder behaviour', () => {
  const sceneGrid = read('app/components/SceneGrid.js');
  const thumbGrid = read('app/components/ThumbGrid.js');
  const scene = read('app/components/Scene.js');
  const thumb = read('app/components/Thumb.js');
  const visibleThumbGrid = read('app/containers/VisibleThumbGrid.js');
  const visibleSceneGrid = read('app/containers/VisibleSceneGrid.js');
  for (const source of [sceneGrid, thumbGrid]) {
    assert.ok(source.includes("from '@dnd-kit/react'"));
    assert.ok(source.includes("from '@dnd-kit/react/sortable'"));
    assert.ok(source.includes('useSortable'));
    assert.ok(source.includes('isSortable'));
    assert.ok(!source.includes('react-sortable-hoc'));
  }
  assert.ok(scene.includes('sortableHandleRef'));
  assert.ok(thumb.includes('sortableHandleRef'));
  assert.ok(thumbGrid.includes('thumbElementRef'));
  assert.ok(thumbGrid.includes('getBoundingClientRect()'));
  assert.ok(visibleThumbGrid.includes('this.handleSortEnd'));
  assert.ok(visibleSceneGrid.includes("import arrayMove from '../utils/arrayMove';"));
  assert.ok(visibleThumbGrid.includes("import arrayMove from '../utils/arrayMove';"));
});


test('React 19 components receive dnd-kit refs and do not rely on retired function defaults or legacy context', () => {
  const thumb = read('app/components/Thumb.js');
  assert.ok(thumb.includes('sortableRef,'));
  assert.ok(thumb.includes('sortableHandleRef,'));
  assert.ok(thumb.includes('isDragging,'));
  assert.ok(thumb.includes('controllersAreVisible = false'));
  assert.ok(thumb.includes('hidden = false'));
  assert.ok(thumb.includes('keyObject = {}'));
  assert.ok(thumb.includes('onOver = null'));
  assert.ok(thumb.includes('onSelect = null'));
  assert.ok(thumb.includes('selected = false'));
  assert.ok(!thumb.includes('Thumb.defaultProps'));

  for (const path of [
    'app/containers/App.js',
    'app/components/VideoPlayer.js',
    'app/containers/SettingsList.js',
    'app/containers/VisibleSceneGrid.js',
    'app/containers/VisibleThumbGrid.js',
  ]) {
    assert.ok(!read(path).includes('.contextTypes'), path + ' must not declare legacy contextTypes');
  }
  for (const path of [
    'app/components/HeaderComponent.js',
    'app/components/Footer.js',
    'app/components/Timeline.js',
    'app/components/ThumbGridHeader.js',
    'app/components/Scene.js',
  ]) {
    assert.ok(!read(path).includes('.defaultProps'), path + ' must not use function-component defaultProps');
  }
});


test('ESLint 10 uses flat config and preserves React, Flow, import, promise and browser checks', () => {
  const manifest = JSON.parse(read('package.json'));
  const config = read('eslint.config.mjs');
  const workflow = read('.github/workflows/native-arm64.yml');

  assert.equal(manifest.devDependencies.eslint, '^10.17.0');
  assert.equal(manifest.devDependencies['eslint-stylistic-airbnb'], '^3.2.0');
  assert.equal(manifest.devDependencies['@stylistic/eslint-plugin'], '^6.1.0');
  assert.equal(manifest.devDependencies['@eslint/compat'], '^2.1.1');
  assert.equal(manifest.devDependencies['hermes-eslint'], '^0.37.0');
  assert.equal(manifest.devDependencies['eslint-plugin-ft-flow'], '^3.0.11');
  assert.equal(manifest.devDependencies['eslint-plugin-react'], '^7.37.5');
  assert.equal(manifest.devDependencies['eslint-plugin-react-hooks'], '^7.1.1');
  assert.equal(manifest.devDependencies['eslint-plugin-jsx-a11y'], '^6.10.2');
  assert.equal(manifest.devDependencies['eslint-plugin-import-x'], '^4.20.5');
  assert.equal(manifest.devDependencies['eslint-plugin-compat'], '^7.0.2');
  assert.equal(manifest.devDependencies['eslint-plugin-promise'], '^7.3.0');
  assert.equal(manifest.devDependencies['eslint-config-prettier'], '^10.2.0');
  assert.equal(manifest.devDependencies.prettier, '^3.10.3');
  assert.equal(manifest.devDependencies['lint-staged'], '^17.7.1');
  assert.equal(manifest.scripts.lint, 'eslint --cache --suppressions-location eslint-suppressions.json --prune-suppressions .');
  assert.equal(manifest.scripts['lint-baseline'], 'eslint --cache --suppress-all --suppressions-location eslint-suppressions.json .');

  assert.ok(config.includes("from 'hermes-eslint'"));
  assert.ok(config.includes("from '@eslint/compat'"));
  assert.ok(config.includes("airbnb.configs['flat/compat']"));
  assert.ok(config.includes("importX.configs['flat/recommended']"));
  assert.ok(config.includes("promise.configs['flat/recommended']"));
  assert.ok(config.includes("compat.configs['flat/recommended']"));
  assert.ok(config.includes('react.configs.flat.recommended'));
  assert.ok(config.includes('reactHooks.configs.flat.recommended'));
  assert.ok(config.includes('jsxA11y.configs.recommended.rules'));
  assert.ok(config.includes("'ft-flow/valid-syntax': 'error'"));
  assert.ok(config.includes("'react/prop-types': 'off'"));
  assert.ok(config.includes("'no-console': 'off'"));
  assert.ok(config.includes("'no-use-before-define': 'off'"));
  assert.ok(config.includes("'consistent-return': 'off'"));
  assert.ok(config.includes("'react/static-property-placement': 'off'"));
  assert.ok(config.includes("version: '19.3'"));
  assert.ok(config.includes("from 'eslint-config-prettier/flat'"));
  assert.ok(workflow.includes('yarn lint-baseline'));
  assert.ok(workflow.includes('movieprint-eslint-suppressions'));
  assert.ok(workflow.includes('eslint-suppressions.json'));
  assert.ok(!config.includes('babel-eslint'));

  assert.equal(existsSync(new URL('../.eslintrc.js', import.meta.url)), false);
  assert.equal(existsSync(new URL('../.eslintignore', import.meta.url)), false);
  assert.equal(existsSync(new URL('../.prettierignore', import.meta.url)), true);
  assert.equal(manifest.devDependencies['babel-eslint'], undefined);
  assert.equal(manifest.devDependencies['eslint-config-airbnb'], undefined);
  assert.equal(manifest.devDependencies['eslint-config-erb'], undefined);
  assert.equal(manifest.devDependencies['eslint-plugin-flowtype'], undefined);
  assert.equal(manifest.devDependencies['eslint-plugin-import'], undefined);
  assert.equal(manifest.devDependencies['eslint-plugin-prettier'], undefined);
  assert.equal(manifest.devDependencies.husky, undefined);
});
test('SwiftUI @main entry point is kept outside the special main.swift filename', () => {
  assert.equal(existsSync(new URL('../native/MoviePrintNativeHost/Sources/MoviePrintNativeHost/main.swift', import.meta.url)), false);
  assert.ok(read('native/MoviePrintNativeHost/Sources/MoviePrintNativeHost/MoviePrintNativeHostApp.swift').includes('@main'));
});

test('native-only cleanup retires unused Jest and development-server scaffolding', () => {
  const manifest = JSON.parse(read('package.json'));
  for (const path of [
    'app/utils/runtimeAdapter.test.js',
    'configs/webpack.config.eslint.js',
    'internals/scripts/CheckPortInUse.js',
    'internals/scripts/BabelRegister.js',
  ]) {
    assert.equal(existsSync(new URL('../' + path, import.meta.url)), false, path + ' must be retired');
  }
  for (const dependency of [
    'concurrently',
    'detect-port',
    'eslint-import-resolver-webpack',
    'eslint-plugin-jest',
    'express',
    'flow-runtime',
    'identity-obj-proxy',
    'minimist',
    'npm-logical-tree',
    'react-modal',
    'rimraf',
    'stylefmt',
    'webpack-dev-server',
  ]) {
    assert.equal(manifest.devDependencies?.[dependency], undefined, dependency + ' is no longer used');
    assert.equal(manifest.dependencies?.[dependency], undefined, dependency + ' is no longer used');
  }
  assert.equal(manifest.dependencies['prop-types'], '^15.8.1');
  assert.equal(manifest.dependencies['rc-tooltip'], undefined);
  assert.equal(manifest.dependencies['@rc-component/slider'], '^1.2.1');
  assert.equal(manifest.dependencies['@rc-component/tooltip'], '^1.5.2');
  assert.equal(manifest.dependencies.uuid, '^14.0.3');
  assert.equal(existsSync(new URL('../.eslintrc.js', import.meta.url)), false);
  assert.equal(existsSync(new URL('../eslint.config.mjs', import.meta.url)), true);
});

test('native renderer removes the final hot-reload block and unused runtime helper', () => {
  const developmentStore = read('app/store/configureStore.dev.js');
  const runtimeAdapter = read('app/utils/runtimeAdapter.js');
  const baseWebpack = read('configs/webpack.config.base.js');
  assert.ok(!developmentStore.includes('module.hot'));
  assert.ok(!runtimeAdapter.includes('fileNameFromPath'));
  assert.ok(!baseWebpack.includes('filterDepWithoutEntryPoints'));
  assert.ok(!baseWebpack.includes('possibleExternals'));
});

test('native Webpack base config retains the Babel loader for JSX', () => {
  const baseWebpack = read('configs/webpack.config.base.js');
  assert.ok(baseWebpack.includes('test: /\\.jsx?$/,'), 'JSX files must match the Babel loader rule');
  assert.ok(baseWebpack.includes("loader: 'babel-loader'"));
});

test('browser renderer does not bundle Node filesystem code for face-api.js', () => {
  const baseWebpack = read('configs/webpack.config.base.js');
  const appActions = read('app/actions/index.js');
  assert.ok(baseWebpack.includes('fallback: {'));
  assert.ok(baseWebpack.includes('fs: false'));
  assert.ok(!baseWebpack.includes("node: {"));
  assert.ok(!appActions.includes("from 'uuid/v4'"));
  assert.ok(appActions.includes("v4 as uuidV4"));
});


test('Babel core is current Babel 7 and satisfies the modern loader requirements', () => {
  const manifest = JSON.parse(read('package.json'));
  assert.equal(manifest.devDependencies['@babel/core'], '^7.29.21');
  assert.equal(manifest.devDependencies['babel-loader'], '^10.1.1');
  assert.equal(manifest.engines.node, '>=22.18.0');
});

test('third-party CSS data URI normalization only fixes malformed double-semicolon font URLs', () => {
  const malformed = 'src: url(data:application/x-font-ttf;charset=utf-8;;base64,AAECAw==);';
  const valid = 'src: url(data:font/woff2;base64,AAECAw==);';
  assert.equal(
    normalizeCssDataUris(malformed),
    'src: url(data:application/x-font-ttf;charset=utf-8;base64,AAECAw==);'
  );
  assert.equal(normalizeCssDataUris(valid), valid);
});


test('native renderer asset verifier uses valid CSS URL patterns', () => {
  const verifier = read('scripts/verify-native-renderer-assets.mjs');
  assert.ok(verifier.includes(String.raw`const cssUrlPattern = /url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi;`));
  assert.ok(verifier.includes(String.raw`if (/^(?:data:|https?:|\/\/|#|blob:)/i.test(rawUrl)) continue;`));
});

test('Webpack 5 native CSS and Asset Modules preserve the renderer output contract', () => {
  const manifest = JSON.parse(read('package.json'));
  const renderer = read('configs/webpack.config.renderer.prod.babel.js');
  const nativeRenderer = read('configs/webpack.config.native.renderer.babel.js');
  const base = read('configs/webpack.config.base.js');
  const globalCss = read('app/app.global.css');
  const publicPathBootstrap = read('app/utils/setPublicPath.js');
  assert.ok(renderer.includes('css: true'));
  assert.ok(renderer.includes("type: 'css/module'"));
  assert.ok(renderer.includes("include: /node_modules/"));
  assert.ok(renderer.includes("exclude: /node_modules/"));
  assert.ok(renderer.includes("type: 'css'"));
  assert.ok(renderer.includes("localIdentName: '[name]__[local]__[hash:base64:5]'"));
  assert.ok(renderer.includes("cssFilename: '[name].css'"));
  assert.ok(renderer.includes("publicPath: './'"));
  assert.ok(renderer.includes("path.join(__dirname, '..', 'app/utils/setPublicPath')"));
  assert.ok(renderer.includes("path.join(__dirname, '..', 'app/index')"));
  assert.ok(publicPathBootstrap.includes("__webpack_public_path__ = './dist/'"));
  assert.ok(renderer.includes("type: 'asset'"));
  assert.ok(renderer.includes("type: 'asset/resource'"));
  assert.ok(base.includes("from 'node:url'"));
  assert.ok(base.includes('fileURLToPath(import.meta.url)'));
  assert.ok(base.includes('fallback: {'));
  assert.ok(base.includes('fs: false'));
  assert.ok(base.includes("path: 'path-browserify'"));
  assert.ok(base.includes('fullySpecified: false'));
  assert.ok(base.includes('include: /node_modules/'));
  assert.ok(base.includes('test: /\\.m?js$/'));
  assert.equal(manifest.devDependencies['path-browserify'], '^1.0.1');
  assert.ok(renderer.includes("type: 'css/auto'"));
  assert.ok(renderer.includes('normalize-css-data-uris-loader.cjs'));
  assert.ok(renderer.includes("from './webpack.config.base.js'"));
  assert.ok(nativeRenderer.includes("from './webpack.config.renderer.prod.babel.js'"));
  assert.ok(!globalCss.includes("@import '~"));
  assert.ok(nativeRenderer.includes("type: 'var'"));
  for (const dependency of [
    'mini-css-extract-plugin',
    'css-loader',
    'url-loader',
    'file-loader',
    'style-loader',
    'optimize-css-assets-webpack-plugin',
    'terser-webpack-plugin',
  ]) {
    assert.equal(manifest.devDependencies[dependency], undefined);
  }
});


test('save-all export uses the target movie and completes from the updated sheet list', () => {
  const app = read('app/containers/App.js');
  const saveEventStart = app.indexOf("runtimeEvents.on('received-saved-file'");
  const saveEventEnd = app.indexOf("runtimeEvents.on('received-saved-file-error'", saveEventStart);
  const saveEvent = app.slice(saveEventStart, saveEventEnd);
  assert.ok(saveEvent.includes('this.setState({ savingMoviePrint: false });'));
  assert.ok(!saveEvent.includes('setTimeout'));
  assert.ok(read('app/components/Footer.js').includes('Save contact sheet'));
  assert.ok(read('app/containers/SettingsList.js').includes('File name when saving a contact sheet'));
  assert.ok(saveEvent.includes("const completedSheets = sheetsToPrint.filter(item => item.status !== 'undefined')"));
  assert.ok(saveEvent.includes("completedSheets.every(item => item.status === 'done')"));
  assert.ok(!saveEvent.includes('this.state.sheetsToPrint.filter'));

  const saveAllStart = app.indexOf('if (sheetsToPrint.length !== 0)');
  const scaleCallStart = app.indexOf('const scaleValueObject = getScaleValueObject(', saveAllStart);
  const embedStart = app.indexOf('const dataToEmbed = prepareDataToExportOrEmbed(', scaleCallStart);
  const scaleCall = app.slice(scaleCallStart, embedStart);
  assert.ok(scaleCall.includes('tempFile.thumbCount'));
  assert.ok(!scaleCall.includes('file.thumbCount'));
});


test('native individual-frame export propagates empty-frame failures during batch export', () => {
  const saveThumb = read('app/utils/saveThumb.js');
  const branchStart = saveThumb.indexOf('if (!captured || !captured.base64)');
  const branchEnd = saveThumb.indexOf('const result = await platformRuntime.writeBase64File', branchStart);
  const missingFrameBranch = saveThumb.slice(branchStart, branchEnd);
  assert.ok(missingFrameBranch.includes('const emptyFrameError = new Error(\'Frame is empty\')'));
  assert.ok(missingFrameBranch.includes('if (throwOnError)'));
  assert.ok(missingFrameBranch.includes('throw emptyFrameError'));
  assert.ok(missingFrameBranch.includes("sendEvent('received-saved-file-error', emptyFrameError.message)"));
});


test('save-all marks only the sheet whose thumbnail capture actually finished', () => {
  const app = read('app/containers/App.js');
  const eventStart = app.indexOf("runtimeEvents.on('finished-getting-thumbs'");
  const eventEnd = app.indexOf("runtimeEvents.on('clearScenes'", eventStart);
  const eventHandler = app.slice(eventStart, eventEnd);
  assert.ok(eventHandler.includes('item.fileId !== fileId || item.sheetId !== sheetId'));
});


test('cancelling save-all prevents the component update loop from starting another sheet', () => {
  const app = read('app/containers/App.js');
  const queueStart = app.indexOf('if (filesToLoad.length === 0 && savingAllMoviePrints)');
  const queueEnd = app.indexOf('    // run if there was a change in the sheetsToUpdate array', queueStart);
  assert.ok(queueStart >= 0);
  assert.ok(queueEnd > queueStart);
  assert.ok(app.slice(queueStart, queueEnd).includes('if (sheetsToPrint.length !== 0)'));
});


test('native movie removal and clear release decoder sessions and file access', () => {
  const app = read('app/containers/App.js');
  const actions = read('app/actions/index.js');
  assert.ok(actions.includes('platformRuntime.closeMediaSession(fileId)'));
  assert.ok(actions.includes('platformRuntime.stopFileAccess(filePath)'));
  assert.ok(actions.includes('platformRuntime.closeAllMediaSessions()'));
  assert.ok(actions.includes('.filter(file => file && file.path)'));
  assert.ok(actions.includes('map(file => platformRuntime.stopFileAccess(file.path)'));
  assert.ok(app.includes('dispatch(removeMovieListItem(fileId, file && file.path))'));
  assert.ok(app.includes('dispatch(clearMovieList(files))'));
  assert.ok(app.includes('platformRuntime.stopFileAccess(file.path)'));
});

test('native face scans are cancelled before the renderer releases sessions on unmount', () => {
  const app = read('app/containers/App.js');
  const unmountStart = app.indexOf('componentWillUnmount() {');
  const unmountEnd = app.indexOf('  handleKeyPress(event)', unmountStart);
  const unmountMethod = app.slice(unmountStart, unmountEnd);
  assert.ok(unmountMethod.includes('nativeFaceScanner.cancel(file.id)'));
  assert.ok(unmountMethod.indexOf('nativeFaceScanner.cancel(file.id)') < unmountMethod.indexOf('closeAllMediaSessions()'));
});

test('native face scans are cancelled before movies are removed, replaced or cleared', () => {
  const app = read('app/containers/App.js');
  const removeStart = app.indexOf('onRemoveMovieListItem = async fileId =>');
  const removeEnd = app.indexOf('onEditTransformListItemClick', removeStart);
  const removeMethod = app.slice(removeStart, removeEnd);
  const dropStart = app.indexOf('onDrop(droppedFiles) {');
  const dropEnd = app.indexOf('  checkForUpdates()', dropStart);
  const dropMethod = app.slice(dropStart, dropEnd);
  const clearStart = app.indexOf('onClearMovieList = () =>');
  const clearEnd = app.indexOf('onDeleteSheetClick', clearStart);
  const clearMethod = app.slice(clearStart, clearEnd);

  assert.ok(removeMethod.includes('nativeFaceScanner.cancel(fileId)'));
  assert.ok(removeMethod.indexOf('nativeFaceScanner.cancel(fileId)') < removeMethod.indexOf('releaseObjectUrlsForFile'));
  assert.ok(dropMethod.includes('nativeFaceScanner.cancel(file.id)'));
  assert.ok(dropMethod.includes('if (clearList && platformRuntime.kind === \'native\')'));
  assert.ok(clearMethod.includes('nativeFaceScanner.cancel(file.id)'));
  assert.ok(clearMethod.includes('fileScanRunning: false'));
});

test('Alt-drop replaces old pending imports and revokes old thumbnail object URLs', () => {
  const app = read('app/containers/App.js');
  const actions = read('app/actions/index.js');
  assert.ok(app.includes('filesToLoad: clearList ? response : [...state.filesToLoad, ...response]'));
  assert.ok(app.includes('prevState.filesToLoad[0].id !== filesToLoad[0].id'));
  assert.ok(app.includes('firstQueuedFileChanged'));
  assert.ok(app.includes('this.clearObjectUrlObjects()'));
  assert.ok(actions.includes('dispatch(clearMovieList(filesToClear))'));
  assert.ok(app.includes('window.URL.revokeObjectURL(objectUrl)'));
});


test('new native resource cleanup paths follow the existing React destructuring lint convention', () => {
  const app = read('app/containers/App.js');
  assert.ok(app.includes('const { files: latestFiles } = this.props'));
  assert.ok(app.includes('const { files } = this.props;\n    const { objectUrlObjects } = this.state;'));
  assert.ok(app.includes('const { objectUrlObjects } = this.state;'));
  assert.ok(app.includes('savingAllMoviePrints } = this.state'));
  assert.ok(!app.includes('if (filesToLoad.length === 0 && this.state.savingAllMoviePrints)'));
});


test('video player safely handles empty scene sheets and seeking back to time zero', () => {
  const player = read('app/components/VideoPlayer.js');
  assert.ok(player.includes('if (Number.isFinite(currentTime) && currentTime >= 0)'));
  assert.ok(player.includes('currentScene === undefined || !Array.isArray(allScenes) || allScenes.length === 0'));
  assert.ok(player.includes('if (newSceneToSelect === undefined) {'));
});


test('unsupported and failed movie drops always clear the initial loading indicator', () => {
  const app = read('app/containers/App.js');
  const onDropStart = app.indexOf('  onDrop(droppedFiles) {');
  const onDropEnd = app.indexOf('  checkForUpdates()', onDropStart);
  const onDrop = app.slice(onDropStart, onDropEnd);
  assert.ok(onDrop.includes('const filesToDrop = Array.from(droppedFiles || [])'));
  assert.ok(onDrop.includes('loadingFirstFile: hasSupportedMovie'));
  assert.ok(onDrop.includes('if (!Array.isArray(response) || response.length === 0)'));
  assert.ok(onDrop.includes('this.setState({ loadingFirstFile: false })'));
});


test('movie-import filter tolerates files with a missing MIME type', () => {
  const app = read('app/containers/App.js');
  const actions = read('app/actions/index.js');
  assert.ok(app.includes("(file.type || '').match('video.*')"));
  assert.ok(actions.includes("(files[key].type || '').match('video.*')"));
  assert.ok(actions.includes("(files[key].name || '').match(/.divx|.mkv|.ogg|.VOB/i)"));
});


test('native movie cleanup keeps security-scoped file access until media readers are closed', () => {
  const app = read('app/containers/App.js');
  const actions = read('app/actions/index.js');
  const removeStart = actions.indexOf('export const removeMovieListItem');
  const removeEnd = actions.indexOf('export const updateSheetFilter', removeStart);
  const removeAction = actions.slice(removeStart, removeEnd);
  const clearStart = actions.indexOf('export const clearMovieList');
  const clearEnd = actions.indexOf('export const ', clearStart + 10);
  const clearAction = actions.slice(clearStart, clearEnd);
  assert.ok(removeAction.indexOf('closeMediaSession(fileId)') < removeAction.indexOf('stopFileAccess(filePath)'));
  assert.ok(clearAction.indexOf('closeAllMediaSessions()') < clearAction.indexOf('stopFileAccess(file.path)'));
  assert.ok(app.includes('closeAllMediaSessions()\n        .catch(error => log.error(error))\n        .then(() => Promise.all('));
});


test('Alt-drop waits for old native sessions and file scopes to release before adding the replacement batch', () => {
  const actions = read('app/actions/index.js');
  const addStart = actions.indexOf('export const addMoviesToList');
  const clearCall = actions.indexOf('await dispatch(clearMovieList(filesToClear))', addStart);
  const addDispatch = actions.indexOf("type: 'ADD_MOVIE_LIST_ITEMS'", addStart);
  const clearStart = actions.indexOf('export const clearMovieList');
  const clearSessionClose = actions.indexOf('await platformRuntime.closeAllMediaSessions()', clearStart);
  const clearFileRelease = actions.indexOf('platformRuntime.stopFileAccess(file.path)', clearStart);
  assert.ok(clearCall > addStart && addDispatch > clearCall);
  assert.ok(clearSessionClose > clearStart && clearFileRelease > clearSessionClose);
});

test('production JSX creates elements accepted by the installed React renderer', () => {
  const { transformSync } = require('@babel/core');
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const { code } = transformSync('module.exports = label => <span>{label}</span>', {
    envName: 'production',
    filename: fileURLToPath(new URL('../app/index.js', import.meta.url)),
  });
  const compiled = {};
  require('node:vm').runInNewContext(code, { module: compiled, React, require });
  assert.equal(renderToStaticMarkup(compiled.exports('MoviePrint')), '<span>MoviePrint</span>');
});

test('export flushes layout even when WebKit suspends animation frames', async () => {
  const source = read('app/utils/waitForExportLayout.js');
  const { default: waitForExportLayout } = await import(`data:text/javascript,${encodeURIComponent(source)}`);
  await Promise.all([true, false].map(async hidden => {
    let flushes = 0;
    let pendingFrame;
    let timeout;
    const view = {
      setTimeout(callback) { timeout = callback; return 1; },
      clearTimeout() { timeout = undefined; },
      requestAnimationFrame(callback) { pendingFrame = callback; return 2; },
      cancelAnimationFrame() { pendingFrame = undefined; },
    };
    const ready = waitForExportLayout({ getBoundingClientRect() { flushes += 1; } }, view);
    if (hidden) {
      timeout();
    } else {
      pendingFrame();
      assert.equal(flushes, 0);
      pendingFrame();
    }
    await ready;
    assert.equal(flushes, 1);
    assert.equal(pendingFrame, undefined);
    assert.equal(timeout, undefined);
  }));
});

test('contact sheet headers keep the full filename in a wrapping column beside the app icon', () => {
  const header = read('app/components/ThumbGridHeader.js');
  const css = read('app/components/ThumbGrid.css');
  assert.match(header, /data-tid="movieTitleText"[^>]*>\s*\{fileName\}/);
  assert.ok(header.includes('minHeight: headerHeight'));
  assert.match(header, /data-tid="gridHeaderBrandText">MOVIEPRINT<[^]*data-tid="gridHeaderImg"/);
  assert.match(css, /\.gridHeaderBrand\s*\{[^}]*flex-direction: column[^}]*margin-right: 10%/);
  assert.match(css, /\.gridHeaderImageAndText\s*\{[^}]*display: flex/);
  assert.match(css, /\.gridHeaderText\s*\{[^}]*overflow-wrap: anywhere/);
  assert.deepEqual(readFileSync('app/img/MoviePrint-icon.png'), readFileSync('resources/icon.png'));
});

test('Semantic UI uses the system font without downloading styles or fonts', () => {
  const loader = require('./normalize-css-data-uris-loader.cjs');
  const resourcePath = require.resolve('semantic-ui-css/semantic.min.css');
  const css = loader.call({ resourcePath }, readFileSync(resourcePath, 'utf8'));
  assert.doesNotMatch(css, /fonts\.(googleapis|gstatic)\.com|\bLato\b/i);
  assert.match(css, /font-family:system-ui/);
  assert.match(css, /font-family:Icons/i);
});

test('asset verification rejects external stylesheets and fonts', () => {
  const directory = mkdtempSync(join(tmpdir(), 'movieprint-css-'));
  try {
    writeFileSync(join(directory, 'renderer.css'), [
      '@import "https://example.invalid/style.css";',
      '@font-face { src: url(//example.invalid/font.woff2); }',
    ].join('\n'));
    const result = spawnSync(process.execPath, ['scripts/verify-native-renderer-assets.mjs', directory], {
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /imports a remote stylesheet/);
    assert.match(result.stderr, /references a remote asset/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('native renderer permits local resources and gates external actions', () => {
  const html = read('native/MoviePrintNativeHost/Resources/MoviePrintUI/index.html');
  const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
  assert.ok(policy);
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /connect-src 'self' file: blob: data: movieprint-video:/);
  assert.doesNotMatch(policy, /https?:|wss?:|\*/);
  const host = read('native/MoviePrintNativeHost/Sources/MoviePrintNativeHost/MoviePrintNativeHostApp.swift');
  assert.ok(host.includes('"url-filter":"^https?://"'));
  assert.ok(host.includes('"url-filter":"^wss?://"'));
  assert.match(host, /guard let list else \{[^}]*return\s*\}\s*contentController\.add\(list\)\s*webView\.loadFileURL/);
  assert.ok(host.includes('if (!event.isTrusted) return'));
  assert.ok(host.includes('try await requireClick("openReleasesBtn")'));
  assert.ok(host.includes('delegate: RejectRedirects()'));
  const proxy = read('native/MoviePrintNativeHost/Sources/MoviePrintCore/MoviePrintFFmpegProxy.swift');
  assert.equal(proxy.match(/"-protocol_whitelist", "file", "-i"/g)?.length, 2);
});

test('thumbnail labels stay legible at size 1 while print and larger scales remain proportional', async () => {
  const { default: thumbnailLabelScale } = await import(new URL('../app/utils/thumbnailLabelScale.js', import.meta.url));
  assert.equal(thumbnailLabelScale(120, 0.075, 1, false), 1);
  assert.equal(thumbnailLabelScale(120, 0.075, 1, true), 0.09);
  assert.equal(thumbnailLabelScale(200, 0.075, 10, false), 1.5);
});

test('export names substitute only supported tokens under the WebKit content policy', () => {
  const utils = read('app/utils/utils.js');
  const template = utils.slice(utils.indexOf('export const getCustomFileName'), utils.indexOf('export const getFilePathObject'));
  assert.ok(!utils.includes('new Function('));
  assert.ok(template.includes('values[token.toUpperCase()]'));
  assert.ok(template.includes("'[MPN]': sheetName"));
});
