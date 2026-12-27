/*
 * Small, renderer-safe entry point for the Swift/WebKit bridge.
 *
 * Keep UI components dependent on this module rather than on Electron APIs.
 * The bridge is injected by MoviePrintNativeHost at document start.
 */

const getNativeBridge = () => {
  if (typeof window === 'undefined') {
    return undefined;
  }
  return window.MoviePrintNative;
};

export const isNativeBridgeAvailable = () => {
  const bridge = getNativeBridge();
  return bridge !== undefined && typeof bridge.request === 'function';
};

export const nativeRequest = (method, parameters = {}) => {
  const bridge = getNativeBridge();

  if (bridge === undefined || typeof bridge.request !== 'function') {
    return Promise.reject(
      new Error(
        `MoviePrint native service "${method}" is not available in this runtime.`,
      ),
    );
  }

  return bridge.request(method, parameters);
};

export const nativePlatform = Object.freeze({
  appInfo: () => nativeRequest('app.info'),
  dataDirectory: () => nativeRequest('app.dataDirectory'),
  chooseVideos: () => nativeRequest('files.chooseVideos'),
  chooseExportDirectory: () => nativeRequest('files.chooseExportDirectory'),
  startFileAccess: path => nativeRequest('files.startAccess', { path }),
  stopFileAccess: path => nativeRequest('files.stopAccess', { path }),
  revealInFinder: path => nativeRequest('files.revealInFinder', { path }),
  openExternal: url => nativeRequest('app.openExternal', { url }),
  log: (level, message) => nativeRequest('app.log', { level, message }),
});
