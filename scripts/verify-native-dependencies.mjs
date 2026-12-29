import fs from 'node:fs';
import path from 'node:path';
import { builtinModules } from 'node:module';

const rootManifest = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const manifests = [
  ['package.json', rootManifest],
  ['app/package.json', JSON.parse(fs.readFileSync('app/package.json', 'utf8'))],
];
if (rootManifest.devDependencies?.webpack !== '^5.114.4' ||
    rootManifest.devDependencies?.['webpack-cli'] !== '^8.0.0') {
  throw new Error('The native renderer requires the current Webpack 5 toolchain.');
}
const lintToolchain = {
  eslint: '^10.17.0',
  '@eslint/compat': '^2.1.1',
  'eslint-stylistic-airbnb': '^3.2.0',
  '@stylistic/eslint-plugin': '^6.1.0',
  'eslint-config-prettier': '^10.2.0',
  'eslint-plugin-compat': '^7.0.2',
  'eslint-plugin-ft-flow': '^3.0.11',
  'eslint-plugin-import-x': '^4.20.5',
  'eslint-plugin-jsx-a11y': '^6.10.2',
  'eslint-plugin-promise': '^7.3.0',
  'eslint-plugin-react': '^7.37.5',
  'eslint-plugin-react-hooks': '^7.1.1',
  'hermes-eslint': '^0.37.0',
  globals: '^17.15.0',
  prettier: '^3.10.3',
  'lint-staged': '^17.7.1',
};
for (const [name, version] of Object.entries(lintToolchain)) {
  if (rootManifest.devDependencies?.[name] !== version) {
    throw new Error(name + ' must use ' + version);
  }
}
if (fs.existsSync('.eslintrc.js') || !fs.existsSync('eslint.config.mjs')) {
  throw new Error('The renderer must use the ESLint flat configuration, not legacy eslintrc.');
}
if (rootManifest.devDependencies?.['@babel/core'] !== '^7.29.21' ||
    rootManifest.devDependencies?.['babel-loader'] !== '^10.1.1' ||
    rootManifest.devDependencies?.['@babel/preset-env'] !== '^7.29.20' ||
    rootManifest.devDependencies?.['@babel/preset-flow'] !== '^7.29.17' ||
    rootManifest.devDependencies?.['@babel/preset-react'] !== '^7.29.17' ||
    rootManifest.devDependencies?.['@babel/plugin-transform-class-properties'] !== '^7.29.17') {
  throw new Error('The renderer requires the current compatible Babel 7 presets and transforms.');
}
if (rootManifest.devDependencies?.['flow-bin'] !== '^0.340.0' ||
    rootManifest.devDependencies?.['flow-typed']) {
  throw new Error('Flow must use 0.340 and must not rely on the removed flow-typed installer.');
}
const flowConfig = fs.readFileSync('.flowconfig', 'utf8');
if (flowConfig.includes('missing-local-annot=') || flowConfig.includes('suppress_comment=')) {
  throw new Error('The Flow configuration contains lint/suppression options unsupported by Flow 0.340.');
}
if (!flowConfig.includes('[libs]\nflow-typed/')) {
  throw new Error('The Flow project must load the checked-in flow-typed library directory.');
}
if (flowConfig.includes('flow-typed/npm/**') ||
    flowConfig.includes('flow-typed/environments/**') ||
    flowConfig.includes('esproposal.')) {
  throw new Error('The Flow configuration still contains obsolete ignore or parser options.');
}
const flowModuleStub = fs.readFileSync('flow-typed/module_vx.x.x.js', 'utf8');
if (!flowModuleStub.includes("declare module '*'") ) {
  throw new Error('The checked-in Flow module stub must cover untyped external packages.');
}
if (rootManifest.devDependencies?.['path-browserify'] !== '^1.0.1') {
  throw new Error('The Webpack 5 renderer requires the browser path polyfill.');
}
if (rootManifest.dependencies?.['@dnd-kit/react'] !== '^0.5.4') {
  throw new Error('The renderer must use the React 19-compatible @dnd-kit/react integration.');
}
if (rootManifest.dependencies?.['chart.js'] !== '^4.6.4' ||
    rootManifest.dependencies?.['react-chartjs-2'] !== '^6.0.2') {
  throw new Error('The detection chart must use the current Chart.js and React wrapper versions.');
}
if (rootManifest.dependencies?.['react-dropzone'] !== '^20.2.3') {
  throw new Error('The native renderer must use react-dropzone 20 with the MoviePrint compatibility wrapper.');
}
if (rootManifest.dependencies?.['react-toastify'] !== '^11.2.0') {
  throw new Error('The native renderer must use the current React 19-compatible React Toastify version.');
}
if (rootManifest.dependencies?.dexie !== '^4.4.7') {
  throw new Error('The renderer must use Dexie 4 with the current table class-mapping API.');
}
const reduxVersions = {
  redux: '^5.0.1',
  'react-redux': '^9.3.3',
  'redux-thunk': '^3.1.0',
  'redux-undo': '^1.1.0',
};
for (const [name, version] of Object.entries(reduxVersions)) {
  if (rootManifest.dependencies?.[name] !== version) {
    throw new Error(name + ' must use ' + version);
  }
}
const sliderVersions = {
  '@rc-component/slider': '^1.2.1',
  '@rc-component/tooltip': '^1.5.2',
};
for (const [name, version] of Object.entries(sliderVersions)) {
  if (rootManifest.dependencies?.[name] !== version) {
    throw new Error(name + ' must use ' + version);
  }
}
for (const name of ['rc-slider', 'rc-tooltip']) {
  if (rootManifest.dependencies?.[name]) {
    throw new Error(name + ' must not remain as a direct dependency after the slider migration.');
  }
}
const utilityVersions = {
  uuid: '^14.0.3',
  'compare-versions': '^6.1.1',
};
for (const [name, version] of Object.entries(utilityVersions)) {
  if (rootManifest.dependencies?.[name] !== version) {
    throw new Error(name + ' must use ' + version);
  }
}
if (rootManifest.dependencies?.['semantic-ui-css'] !== '^2.5.0' ||
    rootManifest.devDependencies?.['cross-env'] !== '^10.1.0' ||
    rootManifest.devDependencies?.shelljs !== '^0.10.0') {
  throw new Error('Build tooling and Semantic UI CSS must use their current compatible release ranges.');
}
if (rootManifest.devDependencies?.stylelint !== '^18.3.0' ||
    rootManifest.devDependencies?.['stylelint-config-standard'] !== '^41.1.0' ||
    rootManifest.devDependencies?.['postcss-scss'] !== '^4.0.9') {
  throw new Error('Stylelint must use the current SCSS-compatible v18 toolchain.');
}
for (const unused of ['dotenv', 'ajv', 'shelljs']) {
  if (rootManifest.dependencies?.[unused]) {
    throw new Error(unused + ' must not be a renderer runtime dependency.');
  }
}
const compatibleUtilityVersions = {
  'core-js': '^3.52.0',
  lodash: '^4.18.1',
  'react-color': '^2.19.3',
  'react-draggable': '^4.7.2',
  'react-modal': '^3.16.3',
};
for (const [name, version] of Object.entries(compatibleUtilityVersions)) {
  if (rootManifest.dependencies?.[name] !== version) {
    throw new Error(name + ' must be pinned to the current compatible release range ' + version);
  }
}
if (rootManifest.dependencies?.['react-sortable-hoc']) {
  throw new Error('The retired react-sortable-hoc dependency must not be declared.');
}
for (const path of ['app/containers/SettingsList.js', 'app/components/FloatingMenu.js']) {
  const source = fs.readFileSync(path, 'utf8');
  if (source.includes("from 'rc-slider'") || source.includes("from 'rc-tooltip'") ||
      source.includes('createSliderWithTooltip') || source.includes('handle={handle}')) {
    throw new Error(path + ' still imports the retired slider/tooltip API.');
  }
}
const forbiddenDirect = /^(?:electron(?:-|$)|devtron$|spectron(?:-|$)|node-sass$)/i;
const obsoleteNative = new Set(['@tensorflow/tfjs-node', 'better-sqlite3', 'opencv4nodejs']);
const retiredRendererTooling = new Set([
  'react-hot-loader', '@hot-loader/react-dom', 'react-sortable-hoc',
  'css-loader', 'file-loader', 'mini-css-extract-plugin',
  'optimize-css-assets-webpack-plugin', 'style-loader',
  'terser-webpack-plugin', 'url-loader',
  'connected-react-router', 'history', 'react-router', 'react-router-dom'
]);
const retiredDevelopmentTooling = new Set([
  'babel-eslint', 'eslint-config-airbnb', 'eslint-config-erb', 'eslint-formatter-pretty',
  'eslint-plugin-flowtype', 'eslint-plugin-import',
  'eslint-plugin-prettier', 'husky',
  'concurrently', 'detect-port', 'eslint-import-resolver-webpack', 'eslint-plugin-jest',
  'express', 'flow-runtime', 'identity-obj-proxy', 'minimist', 'npm-logical-tree',
  'rimraf', 'stylefmt', 'webpack-dev-server',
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
]);

for (const [file, manifest] of manifests) {
  for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    for (const name of Object.keys(manifest[section] || {})) {
      if (forbiddenDirect.test(name)) throw new Error(file + ' still declares ' + name);
      if (retiredRendererTooling.has(name)) throw new Error(file + ' still declares retired renderer tooling ' + name);
      if (file === 'package.json' && retiredDevelopmentTooling.has(name)) {
        throw new Error(file + ' still declares unused development tooling ' + name);
      }
      if (file === 'app/package.json' && obsoleteNative.has(name)) {
        throw new Error(file + ' still declares obsolete native module ' + name);
      }
    }
  }
}

const rootLock = fs.readFileSync('yarn.lock', 'utf8');
const appLock = fs.readFileSync('app/yarn.lock', 'utf8');
const headers = text => text.split(/\r?\n/).map(line => line.replace(/^"/, '').replace(/"(?=:)/, ''));
const appHeaders = headers(appLock);
const hasAppLockSelector = selector => appHeaders.some(header => header.includes(selector));

if (manifests[1][1].dependencies?.['face-api.js'] !== '^0.22.2') {
  throw new Error('The browser face-analysis runtime must use face-api.js 0.22.2.');
}
if (!hasAppLockSelector('face-api.js@^0.22.2')) {
  throw new Error('app/yarn.lock must resolve face-api.js 0.22.2.');
}
const rendererFonts = {
  '@fontsource/open-sans': '^6.0.0',
  '@fontsource/roboto-condensed': '^6.0.1',
  '@fontsource/ubuntu': '^5.3.0',
};
for (const [name, version] of Object.entries(rendererFonts)) {
  if (manifests[1][1].dependencies?.[name] !== version) {
    throw new Error(name + ' must use ' + version + ' for self-hosted renderer fonts.');
  }
  if (!hasAppLockSelector(name + '@' + version)) {
    throw new Error('app/yarn.lock must resolve ' + name + ' at ' + version + '.');
  }
}
for (const deprecatedFontPackage of [
  'typeface-open-sans', 'typeface-roboto-condensed', 'typeface-ubuntu'
]) {
  if (manifests[1][1].dependencies?.[deprecatedFontPackage]) {
    throw new Error(deprecatedFontPackage + ' is deprecated; use the matching @fontsource package.');
  }
}
const rendererStyles = fs.readFileSync('app/app.global.css', 'utf8');
for (const fontImport of [
  '@fontsource/open-sans/300.css',
  '@fontsource/open-sans/300-italic.css',
  '@fontsource/open-sans/400.css',
  '@fontsource/open-sans/600.css',
  '@fontsource/open-sans/700.css',
  '@fontsource/roboto-condensed/300.css',
  '@fontsource/roboto-condensed/400.css',
  '@fontsource/roboto-condensed/700.css',
  '@fontsource/ubuntu/300.css',
  '@fontsource/ubuntu/400.css',
]) {
  if (!rendererStyles.includes(fontImport)) {
    throw new Error('The renderer must load required font face ' + fontImport + '.');
  }
}
for (const [name, lock] of [['root', rootLock], ['app', appLock]]) {
  for (const packageName of [
    'electron@', 'electron-builder@', 'electron-log@', 'electron-rebuild@',
    'node-sass@', 'react-hot-loader@', '@hot-loader/react-dom@',
    'react-sortable-hoc@', 'connected-react-router@', 'react-router@',
    'react-router-dom@'
  ]) {
    if (headers(lock).some(header => header.startsWith(packageName))) {
      throw new Error(name + ' yarn.lock still contains ' + packageName);
    }
  }
}
const rootHeaders = headers(rootLock);
const hasLockSelector = selector => rootHeaders.some(header => header.includes(selector));
for (const packageName of ['history@', 'connected-react-router@']) {
  if (rootHeaders.some(header => header.startsWith(packageName))) {
    throw new Error('The root yarn.lock still contains unused routing package ' + packageName);
  }
}
if (!hasLockSelector('@babel/core@^7.29.21')) {
  throw new Error('The lockfile must resolve the Babel 7.29.21 toolchain used by babel-loader 10.');
}
for (const selector of [
  'eslint@^10.17.0',
  'eslint-stylistic-airbnb@^3.2.0',
  'hermes-eslint@^0.37.0',
  'prettier@^3.10.3',
  'lint-staged@^17.7.1',
]) {
  if (!hasLockSelector(selector)) {
    throw new Error('The lockfile must resolve modern lint tooling selector ' + selector);
  }
}
if (!hasLockSelector('flow-bin@^0.340.0')) {
  throw new Error('The lockfile must resolve Flow 0.340.');
}
for (const selector of [
  '@babel/preset-env@^7.29.20',
  '@babel/preset-flow@^7.29.17',
  '@babel/preset-react@^7.29.17',
  '@babel/plugin-transform-class-properties@^7.29.17',
  '@babel/plugin-transform-react-constant-elements@^7.29.17',
  '@babel/plugin-transform-react-inline-elements@^7.29.17',
]) {
  if (!hasLockSelector(selector)) {
    throw new Error('The lockfile must resolve Babel compatibility selector ' + selector);
  }
}
if (!hasLockSelector('chart.js@^4.6.4') ||
    !hasLockSelector('react-chartjs-2@^6.0.2')) {
  throw new Error('The lockfile must resolve the current Chart.js and React wrapper pair.');
}
if (!hasLockSelector('react-dropzone@^20.2.3')) {
  throw new Error('The lockfile must resolve react-dropzone 20.');
}
if (!hasLockSelector('react-toastify@^11.2.0')) {
  throw new Error('The lockfile must resolve React Toastify 11.');
}
if (!hasLockSelector('dexie@^4.4.7')) {
  throw new Error('The lockfile must resolve Dexie 4.');
}
for (const selector of [
  'redux@^5.0.1',
  'react-redux@^9.3.3',
  'redux-thunk@^3.1.0',
  'redux-undo@^1.1.0',
]) {
  if (!hasLockSelector(selector)) {
    throw new Error('The lockfile must resolve Redux compatibility selector ' + selector);
  }
}
for (const selector of [
  '@rc-component/slider@^1.2.1',
  '@rc-component/tooltip@^1.5.2',
]) {
  if (!hasLockSelector(selector)) {
    throw new Error('The lockfile must resolve slider compatibility selector ' + selector);
  }
}
for (const selector of ['uuid@^14.0.3', 'compare-versions@^6.1.1']) {
  if (!hasLockSelector(selector)) {
    throw new Error('The lockfile must resolve utility dependency selector ' + selector);
  }
}
for (const selector of ['semantic-ui-css@^2.5.0', 'cross-env@^10.1.0', 'shelljs@^0.10.0']) {
  if (!hasLockSelector(selector)) {
    throw new Error('The lockfile must resolve build dependency selector ' + selector);
  }
}
for (const selector of [
  'stylelint@^18.3.0',
  'stylelint-config-standard@^41.1.0',
  'postcss-scss@^4.0.9',
]) {
  if (!hasLockSelector(selector)) {
    throw new Error('The lockfile must resolve Stylelint selector ' + selector);
  }
}
for (const selector of [
  'core-js@^3.52.0',
  'lodash@^4.18.1',
  'react-color@^2.19.3',
  'react-draggable@^4.7.2',
  'react-modal@^3.16.3',
]) {
  if (!hasLockSelector(selector)) {
    throw new Error('The lockfile must resolve compatible dependency selector ' + selector);
  }
}
if (!hasLockSelector('path-browserify@^1.0.1')) {
  throw new Error('The lockfile must include the browser path polyfill.');
}
if (!hasLockSelector('sass@^1.99.0') || !hasLockSelector('sass-loader@^17.2.0')) {
  throw new Error('Dart Sass or its current Webpack 5-compatible loader is not locked.');
}
for (const packageName of ['webpack@^5.114.4', 'webpack-cli@^8.0.0', 'webpack-merge@^6.0.1']) {
  if (!hasLockSelector(packageName)) {
    throw new Error('The Webpack 5 lockfile is missing ' + packageName);
  }
}
for (const packageName of ['opencv4nodejs@', 'better-sqlite3@', '@tensorflow/tfjs-node@']) {
  if (headers(appLock).some(header => header.startsWith(packageName))) {
    throw new Error('app/yarn.lock still contains ' + packageName);
  }
}

const walk = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
  if (entry.isDirectory() && ['node_modules', 'dist', '.git'].includes(entry.name)) {
    return [];
  }
  const fullPath = path.join(directory, entry.name);
  return entry.isDirectory() ? walk(fullPath) : [fullPath];
});

const declaredRendererPackages = new Set([
  ...Object.keys(rootManifest.dependencies || {}),
  ...Object.keys(rootManifest.devDependencies || {}),
  ...Object.keys(manifests[1][1].dependencies || {}),
  ...Object.keys(manifests[1][1].devDependencies || {}),
]);
const builtinNames = new Set(builtinModules.map(name => name.replace(/^node:/, '')));
const importPattern = /(?:from\s+|require\s*\(|import\s*\()\s*['"]([^'"]+)['"]/g;
for (const file of walk('app').filter(file => /\.(?:js|jsx|mjs|cjs)$/.test(file) && !file.endsWith('.test.js'))) {
  const source = fs.readFileSync(file, 'utf8');
  for (const match of source.matchAll(importPattern)) {
    const specifier = match[1];
    if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:')) continue;
    const packageName = specifier.startsWith('@')
      ? specifier.split('/').slice(0, 2).join('/')
      : specifier.split('/')[0];
    if (builtinNames.has(packageName)) continue;
    if (!declaredRendererPackages.has(packageName)) {
      throw new Error(file + ' imports undeclared runtime dependency ' + packageName);
    }
  }
}

const forbiddenRuntimePatterns = [
  /\bwindow\.require\s*\(\s*['"]electron['"]\s*\)/,
  /\brequire\s*\(\s*['"]electron['"]\s*\)/,
  /\bfrom\s*['"]electron['"]/,
  /\bipcRenderer\b/,
  /\bwindow\.require\s*\(\s*['"](?:fs|better-sqlite3|opencv4nodejs)['"]\s*\)/,
  /\brequire\s*\(\s*['"](?:better-sqlite3|opencv4nodejs)['"]\s*\)/,
  /\belectron-log\b/,
  /<webview\b/i,
  /webViewPreload/,
];
for (const file of walk('app').filter(file => /\.(?:js|jsx|mjs|cjs|html|htm)$/.test(file))) {
  const source = fs.readFileSync(file, 'utf8');
  for (const pattern of forbiddenRuntimePatterns) {
    if (pattern.test(source)) throw new Error(file + ' contains a forbidden Electron/Node runtime reference: ' + pattern);
  }
}

for (const file of ['app/index.js', 'app/containers/Root.js', 'babel.config.js']) {
  const source = fs.readFileSync(file, 'utf8');
  if (['react-hot-loader', '@hot-loader/react-dom', 'PLAIN_HMR'].some(value => source.includes(value))) {
    throw new Error(file + ' still contains retired hot-reload infrastructure.');
  }
}

if (process.argv.includes('--renderer')) {
  const bundlePath = 'app/dist/renderer.prod.js';
  if (!fs.existsSync(bundlePath)) throw new Error('Missing native renderer: ' + bundlePath);
  const bundle = fs.readFileSync(bundlePath, 'utf8');
  for (const pattern of forbiddenRuntimePatterns) {
    if (pattern.test(bundle)) throw new Error('Native renderer includes forbidden runtime reference: ' + pattern);
  }
}

for (const name of ['utils/runtimeAdapter.test.js']) {
  if (fs.existsSync(path.join('app', name))) {
    throw new Error('Retired Jest test file must not be present: app/' + name);
  }
}
if (fs.existsSync('configs/webpack.config.eslint.js')) {
  throw new Error('Obsolete ESLint Webpack resolver configuration must be removed.');
}

const retiredWorkerEntrypoints = [
  'worker.html',
  'worker_opencv.html',
  'worker_database.html',
  'worker_printPDF.html',
];
for (const name of retiredWorkerEntrypoints) {
  if (fs.existsSync(path.join('app', name))) {
    throw new Error('Retired Electron worker entrypoint must not be present: app/' + name);
  }
}

console.log('Native dependency and source audit passed.');
