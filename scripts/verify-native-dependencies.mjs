import fs from 'node:fs';

const manifests = [
  ['package.json', JSON.parse(fs.readFileSync('package.json', 'utf8'))],
  ['app/package.json', JSON.parse(fs.readFileSync('app/package.json', 'utf8'))],
];
const forbiddenDirect = /^(?:electron(?:-|$)|devtron$|spectron(?:-|$)|node-sass$)/i;
const obsoleteNative = new Set(['@tensorflow/tfjs-node', 'better-sqlite3', 'opencv4nodejs']);

for (const [path, manifest] of manifests) {
  for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    for (const name of Object.keys(manifest[section] || {})) {
      if (forbiddenDirect.test(name)) throw new Error(`${path} still declares ${name}`);
      if (path === 'app/package.json' && obsoleteNative.has(name)) {
        throw new Error(`${path} still declares obsolete native module ${name}`);
      }
    }
  }
}

const rootLock = fs.readFileSync('yarn.lock', 'utf8');
const appLock = fs.readFileSync('app/yarn.lock', 'utf8');
for (const [name, lock] of [['root', rootLock], ['app', appLock]]) {
  for (const packageName of ['electron@', 'electron-builder@', 'electron-log@', 'electron-rebuild@', 'node-sass@']) {
    if (lock.includes(packageName)) throw new Error(`${name} yarn.lock still contains ${packageName}`);
  }
}
if (!rootLock.includes('\"sass@^1.99.0\":') || !rootLock.includes('sass-loader@^10.4.1:')) {
  throw new Error('Dart Sass or its Webpack-compatible loader is not locked.');
}
for (const packageName of ['opencv4nodejs@', 'better-sqlite3@', '@tensorflow/tfjs-node@']) {
  if (appLock.includes(packageName)) throw new Error(`app/yarn.lock still contains ${packageName}`);
}

if (process.argv.includes('--renderer')) {
  const bundlePath = 'app/dist/renderer.prod.js';
  if (!fs.existsSync(bundlePath)) throw new Error(`Missing native renderer: ${bundlePath}`);
  const bundle = fs.readFileSync(bundlePath, 'utf8');
  const forbidden = [
    /window\.require\s*\(\s*['"]electron['"]\s*\)/,
    /\brequire\s*\(\s*['"]electron['"]\s*\)/,
    /window\.require\s*\(\s*['"](?:opencv4nodejs|better-sqlite3|@tensorflow\/tfjs-node)['"]\s*\)/,
    /electron-log/,
    /window\\.require\\s*\\(\\s*['\"]fs['\"]\\s*\\)/,
  ];
  for (const pattern of forbidden) {
    if (pattern.test(bundle)) throw new Error(`Native renderer includes forbidden runtime reference: ${pattern}`);
  }
}

console.log('Native dependency audit passed.');
