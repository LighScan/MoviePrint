/*
 * Small, renderer-safe entry point for the Swift/WebKit bridge.
 * The bridge is injected by MoviePrintNativeHost at document start.
 */

const getNativeBridge = () => {
  if (typeof window === 'undefined') return undefined;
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
      new Error('MoviePrint native service "' + method + '" is not available in this runtime.'),
    );
  }
  return bridge.request(method, parameters);
};

export const subscribeNativeEvent = (eventName, listener) => {
  const bridge = getNativeBridge();
  if (bridge === undefined || typeof bridge.subscribe !== 'function') {
    throw new Error('MoviePrint native event delivery is not available in this runtime.');
  }
  if (typeof eventName !== 'string' || typeof listener !== 'function') {
    throw new TypeError('A native event name and listener function are required.');
  }
  return bridge.subscribe(eventName, listener);
};

export const nativePlatform = Object.freeze({
  appInfo: () => nativeRequest('app.info'),
  openMediaSession: (fileId, filePath) =>
    nativeRequest('media.openSession', { fileId, filePath }),
  detectInOutPoints: (fileId, useRatio, options = {}) =>
    nativeRequest('media.detectInOutPoints', { fileId, useRatio, ...options }),
  scanScenes: (fileId, filePath, useRatio, threshold, sheetId, transformObject, detectionMethod) =>
    nativeRequest('media.scanScenes', {
      fileId, filePath, useRatio, threshold, sheetId, transformObject, detectionMethod,
    }),
  cancelSceneScan: fileId => nativeRequest('media.cancelSceneScan', { fileId }),
  closeMediaSession: fileId =>
    nativeRequest('media.closeSession', { fileId }),
  closeAllMediaSessions: () =>
    nativeRequest('media.closeAllSessions'),
  readMediaFrame: (fileId, frameNumber, options = {}) =>
    nativeRequest('media.readFrame', { fileId, frameNumber, ...options }),
  readMediaFrames: (fileId, frameNumbers, options = {}) =>
    nativeRequest('media.readFrames', { fileId, frameNumbers, ...options }),
  sendEvent: (event, ...args) =>
    nativeRequest('app.emitEvent', { event, arguments: args }),
  saveReduxState: (stateId, timeStamp, state) =>
    nativeRequest('database.saveReduxState', { stateId, timeStamp, state }),
  deleteReduxState: () => nativeRequest('database.deleteReduxState'),
  deleteFrameScanTables: fileId => nativeRequest('database.deleteFrameScanTables', { fileId }),
  insertFrameScanArray: (fileId, records) =>
    nativeRequest('database.insertFrameScanArray', { fileId, records }),
  insertFaceScanArray: (fileId, records) =>
    nativeRequest('database.insertFaceScanArray', { fileId, records }),
  getFrameScanByFileId: fileId =>
    nativeRequest('database.getFrameScanByFileId', { fileId }),
  getFaceScanByFileId: (fileId, frameNumbers) =>
    nativeRequest('database.getFaceScanByFileId', { fileId, frameNumbers }),
  getFrameScanCount: fileId =>
    nativeRequest('database.getFrameScanCount', { fileId }),
  dataDirectory: () => nativeRequest('app.dataDirectory'),
  chooseVideos: () => nativeRequest('files.chooseVideos'),
  readMoviePrint: () => nativeRequest('files.readMoviePrint'),
  getFileInfo: path => nativeRequest('files.getFileInfo', { path }),
  chooseExportDirectory: () => nativeRequest('files.chooseExportDirectory'),
  saveTextFile: (id, defaultPath, text) =>
    nativeRequest('files.saveTextFile', { id, defaultPath, text }),
  writeBase64File: (id, path, base64, overwrite = false, isSingleThumb = true, emitSavedEvent = true) =>
    nativeRequest('files.writeBase64File', {
      id, path, base64, overwrite, isSingleThumb, emitSavedEvent,
    }),
  startFileAccess: path => nativeRequest('files.startAccess', { path }),
  stopFileAccess: path => nativeRequest('files.stopAccess', { path }),
  revealInFinder: path => nativeRequest('files.revealInFinder', { path }),
  openInFinder: (path, isFolder = false) =>
    nativeRequest('files.openInFinder', { path, isFolder }),
  openExternal: url => nativeRequest('app.openExternal', { url }),
  log: (level, message) => nativeRequest('app.log', { level, message }),
  subscribe: (eventName, listener) => subscribeNativeEvent(eventName, listener),
});