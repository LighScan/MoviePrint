/* Native host bridge used by the WKWebView renderer. */

const unsupported = (runtimeName, capability) =>
  Promise.reject(
    new Error(
      'MoviePrint ' + runtimeName + ' runtime does not implement "' +
        capability + '" yet.',
    ),
  );

/**
 * Adapts native event payloads to the positional listener contract used by the UI.
 */
export const subscribeNativeIPCEvent = (platformRuntime, eventName, listener) => {
  if (
    !platformRuntime ||
    platformRuntime.kind !== 'native' ||
    typeof platformRuntime.subscribe !== 'function' ||
    typeof listener !== 'function'
  ) {
    throw new TypeError('A native runtime and event listener are required.');
  }
  return platformRuntime.subscribe(eventName, (_nativeEvent, ...args) => {
    listener({ sender: null }, ...args);
  });
};

// Independently loaded renderer modules communicate through the same bridge.
// Keep their local events shared without leaking them into another window.
const listenersByBridge = new WeakMap();

export const createNativeRuntimeAdapter = bridge => {
  if (!bridge || typeof bridge.request !== 'function' || typeof bridge.subscribe !== 'function') {
    throw new TypeError('The native runtime requires request() and subscribe() bridge methods.');
  }

  if (!listenersByBridge.has(bridge)) listenersByBridge.set(bridge, new Map());
  const localListeners = listenersByBridge.get(bridge);
  const subscribe = (eventName, listener) => {
    if (typeof eventName !== 'string' || typeof listener !== 'function') {
      throw new TypeError('A native event name and listener function are required.');
    }
    const unsubscribeNative = bridge.subscribe(eventName, listener);
    if (!localListeners.has(eventName)) localListeners.set(eventName, new Set());
    localListeners.get(eventName).add(listener);
    let subscribed = true;
    return () => {
      if (!subscribed) return;
      subscribed = false;
      const listeners = localListeners.get(eventName);
      if (listeners) {
        listeners.delete(listener);
        if (listeners.size === 0) localListeners.delete(eventName);
      }
      if (typeof unsubscribeNative === 'function') unsubscribeNative();
    };
  };
  const sendEvent = (event, ...args) => {
    if (typeof event !== 'string' || event.length === 0) {
      return Promise.reject(new TypeError('A native event name is required.'));
    }
    // Preserve the asynchronous delivery behaviour of the former bridge request
    // without sending renderer-owned events out to Swift and back again.
    return Promise.resolve().then(() => {
      const listeners = localListeners.get(event);
      if (listeners) {
        const nativeEvent = Object.freeze({ type: 'movieprint-native-event', name: event });
        Array.from(listeners).forEach(listener => {
          try {
            listener(nativeEvent, ...args);
          } catch (error) {
            console.error('MoviePrint native event listener failed:', error);
          }
        });
      }
      return { emitted: true };
    });
  };

  // Keep the existing inline transport for older hosts and for WebKit builds
  // where custom-scheme fetches are unavailable. Retry only the affected frame.
  let resourceDelivery = true;
  const singleFrame = options => bridge.request('media.readFrame', options);
  const batchFrames = options => bridge.request('media.readFrames', options);
  const readFrames = async (request, parameters) => {
    if (parameters.delivery !== 'resource') return request(parameters);
    const options = { ...parameters };
    if (!resourceDelivery) delete options.delivery;
    const response = await request(options);
    const resolveFrame = async frame => {
      if (!frame || !frame.resourceURL) return frame;
      try {
        if (!/^movieprint-frame:\/\/image\/[a-f0-9-]{36}$/i.test(frame.resourceURL)) {
          throw new Error('Invalid thumbnail resource URL.');
        }
        const result = await fetch(frame.resourceURL, { credentials: 'omit' });
        if (!result.ok) throw new Error('Thumbnail transfer failed.');
        const blob = await result.blob();
        if (!blob.size || blob.type !== frame.mimeType) throw new Error('Invalid thumbnail data.');
        return { ...frame, blob };
      } catch {
        resourceDelivery = false;
        const retry = { ...parameters, frameNumber: frame.requestedFrameNumber };
        delete retry.delivery;
        delete retry.frameNumbers;
        return singleFrame(retry);
      }
    };
    return Array.isArray(response) ? Promise.all(response.map(resolveFrame)) : resolveFrame(response);
  };

  return Object.freeze({
    kind: 'native',
    capabilities: Object.freeze({
      appInfo: true,
      dataDirectory: true,
      fileDialogs: true,
      securityScopedFileAccess: true,
      externalLinks: true,
      nativeEvents: true,
      legacyIPC: false,
    }),
    latestRelease: () => bridge.request('app.latestRelease'),
    appInfo: () => bridge.request('app.info'),
    openMediaSession: (fileId, filePath) =>
      bridge.request('media.openSession', { fileId, filePath }),
    playbackURL: (fileId, filePath) =>
      bridge.request('media.playbackURL', { fileId, filePath }),
    detectInOutPoints: (fileId, useRatio, options = {}) =>
      bridge.request('media.detectInOutPoints', { fileId, useRatio, ...options }),
    scanScenes: (fileId, filePath, useRatio, threshold, sheetId, transformObject, detectionMethod) =>
      bridge.request('media.scanScenes', {
        fileId, filePath, useRatio, threshold, sheetId, transformObject, detectionMethod,
      }),
    cancelSceneScan: fileId =>
      bridge.request('media.cancelSceneScan', { fileId }),
    closeMediaSession: fileId =>
      bridge.request('media.closeSession', { fileId }),
    closeAllMediaSessions: () =>
      bridge.request('media.closeAllSessions'),
    readMediaFrame: (fileId, frameNumber, options = {}) =>
      readFrames(singleFrame, { fileId, frameNumber, ...options }),
    readMediaFrames: (fileId, frameNumbers, options = {}) =>
      readFrames(batchFrames, { fileId, frameNumbers, ...options }),
    sendEvent,
    saveReduxState: (stateId, timeStamp, state) =>
      bridge.request('database.saveReduxState', { stateId, timeStamp, state }),
    deleteReduxState: () => bridge.request('database.deleteReduxState'),
    deleteFrameScanTables: fileId =>
      bridge.request('database.deleteFrameScanTables', fileId ? { fileId } : {}),
    insertFrameScanArray: (fileId, records) =>
      bridge.request('database.insertFrameScanArray', { fileId, records }),
    insertFaceScanArray: (fileId, records) =>
      bridge.request('database.insertFaceScanArray', { fileId, records }),
    getFrameScanByFileId: fileId =>
      bridge.request('database.getFrameScanByFileId', { fileId }),
    getFaceScanByFileId: (fileId, frameNumbers) =>
      bridge.request('database.getFaceScanByFileId', { fileId, frameNumbers }),
    getFrameScanCount: fileId =>
      bridge.request('database.getFrameScanCount', { fileId }),
    dataDirectory: () => bridge.request('app.dataDirectory'),
    chooseVideos: () => bridge.request('files.chooseVideos'),
    chooseMovieReplacement: defaultPath =>
      bridge.request('files.chooseMovieReplacement', { defaultPath }),
    readMoviePrint: () => bridge.request('files.readMoviePrint'),
    getFileInfo: path => bridge.request('files.getFileInfo', { path }),
    chooseExportDirectory: () => bridge.request('files.chooseExportDirectory'),
    saveTextFile: (id, defaultPath, text) =>
      bridge.request('files.saveTextFile', { id, defaultPath, text }),
    writeBase64File: (id, path, base64, overwrite = false, isSingleThumb = true, emitSavedEvent = true) =>
      bridge.request('files.writeBase64File', {
        id, path, base64, overwrite, isSingleThumb, emitSavedEvent,
      }),
    startFileAccess: path => bridge.request('files.startAccess', { path }),
    stopFileAccess: path => bridge.request('files.stopAccess', { path }),
    revealInFinder: path => bridge.request('files.revealInFinder', { path }),
    openInFinder: (path, isFolder = false) =>
      bridge.request('files.openInFinder', { path, isFolder }),
    openExternal: url => bridge.request('app.openExternal', { url }),
    log: (level, message) => bridge.request('app.log', { level, message }),
    subscribe,
    sendIPC: channel => unsupported('native', 'legacy IPC channel: ' + channel),
  });
};

export const createUnavailableRuntimeAdapter = () =>
  Object.freeze({
    kind: 'browser',
    capabilities: Object.freeze({
      appInfo: false, dataDirectory: false, fileDialogs: false,
      securityScopedFileAccess: false, externalLinks: false,
      nativeEvents: false, legacyIPC: false,
    }),
    latestRelease: () => unsupported('browser', 'app.latestRelease'),
    appInfo: () => unsupported('browser', 'app.info'),
    openMediaSession: () => unsupported('browser', 'media.openSession'),
    playbackURL: () => unsupported('browser', 'media.playbackURL'),
    detectInOutPoints: () => unsupported('browser', 'media.detectInOutPoints'),
    scanScenes: () => unsupported('browser', 'media.scanScenes'),
    cancelSceneScan: () => unsupported('browser', 'media.cancelSceneScan'),
    closeMediaSession: () => unsupported('browser', 'media.closeSession'),
    closeAllMediaSessions: () => unsupported('browser', 'media.closeAllSessions'),
    readMediaFrame: () => unsupported('browser', 'media.readFrame'),
    readMediaFrames: () => unsupported('browser', 'media.readFrames'),
    sendEvent: () => unsupported('browser', 'app.emitEvent'),
    dataDirectory: () => unsupported('browser', 'app.dataDirectory'),
    saveReduxState: () => unsupported('browser', 'database.saveReduxState'),
    deleteReduxState: () => unsupported('browser', 'database.deleteReduxState'),
    deleteFrameScanTables: () => unsupported('browser', 'database.deleteFrameScanTables'),
    insertFrameScanArray: () => unsupported('browser', 'database.insertFrameScanArray'),
    insertFaceScanArray: () => unsupported('browser', 'database.insertFaceScanArray'),
    getFrameScanByFileId: () => unsupported('browser', 'database.getFrameScanByFileId'),
    getFaceScanByFileId: () => unsupported('browser', 'database.getFaceScanByFileId'),
    getFrameScanCount: () => unsupported('browser', 'database.getFrameScanCount'),
    chooseVideos: () => unsupported('browser', 'files.chooseVideos'),
    chooseMovieReplacement: () => unsupported('browser', 'files.chooseMovieReplacement'),
    readMoviePrint: () => unsupported('browser', 'files.readMoviePrint'),
    getFileInfo: () => unsupported('browser', 'files.getFileInfo'),
    chooseExportDirectory: () => unsupported('browser', 'files.chooseExportDirectory'),
    saveTextFile: () => unsupported('browser', 'files.saveTextFile'),
    writeBase64File: () => unsupported('browser', 'files.writeBase64File'),
    startFileAccess: () => unsupported('browser', 'files.startAccess'),
    stopFileAccess: () => unsupported('browser', 'files.stopAccess'),
    revealInFinder: () => unsupported('browser', 'files.revealInFinder'),
    openInFinder: () => unsupported('browser', 'files.openInFinder'),
    openExternal: () => unsupported('browser', 'app.openExternal'),
    log: () => unsupported('browser', 'app.log'),
    subscribe: () => {
      throw new Error('MoviePrint browser runtime does not implement native events.');
    },
    sendIPC: channel => unsupported('browser', 'legacy IPC channel: ' + channel),
  });

export const createRendererRuntimeAdapter = ({ nativeBridge } = {}) => {
  if (nativeBridge && typeof nativeBridge.request === 'function' &&
      typeof nativeBridge.subscribe === 'function') {
    return createNativeRuntimeAdapter(nativeBridge);
  }
  return createUnavailableRuntimeAdapter();
};

export const resolveRendererRuntimeAdapter = () => {
  if (typeof window === 'undefined') return createUnavailableRuntimeAdapter();

  const nativeBridge = window.MoviePrintNative;
  if (nativeBridge && typeof nativeBridge.request === 'function' &&
      typeof nativeBridge.subscribe === 'function') {
    return createNativeRuntimeAdapter(nativeBridge);
  }

  return createUnavailableRuntimeAdapter();
};