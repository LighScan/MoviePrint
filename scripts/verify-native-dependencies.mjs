const rootHeaders = headers(rootLock);
const hasLockSelector = selector => rootHeaders.some(header => header.includes(selector));
if (!hasLockSelector('@babel/core@^7.29.21')) {
  throw new Error('The lockfile must resolve the Babel 7.29.21 toolchain used by babel-loader 10.');
}
if (!hasLockSelector('sass@^1.99.0') || !hasLockSelector('sass-loader@^17.2.0')) {
  throw new Error('Dart Sass or its current Webpack 5-compatible loader is not locked.');
}
for (const packageName of ['webpack@^5.114.4', 'webpack-cli@^8.0.0', 'webpack-merge@^6.0.1']) {
  if (!hasLockSelector(packageName)) {
    throw new Error('The Webpack 5 lockfile is missing ' + packageName);
  }
}