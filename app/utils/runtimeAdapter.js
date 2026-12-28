/*
 * Shared runtime boundary for the legacy Electron renderer and native host.
 * Selected App.js actions use this module; unported operations keep their legacy
 * Electron paths until native equivalents preserve their behaviour.
 */

const unsupported = (runtimeName, capability) =>
  Promise.reject(
    new Error(
      'MoviePrint ' + runtimeName + ' runtime does not implement "' +
        capability + '" yet.',
    ),
  );

const fileNameFromPath = filePath => filePath.split(/[\\/]/).pop() || filePath;

/**
 * Adapts the Swift bridge's (nativeEvent, ...payload) listener contract to
 * the Electron ipcRenderer.on(event, ...payload) shape used by the legacy UI.
 * The native event envelope must not leak into positional IPC payloads.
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

export const createNativeRuntimeAdapter = bridge => {
  if (!bridge || typeof bridge.request !== 'function' || typeof bridge.subscribe !== 'function') {
    throw new TypeError('The native runtime requires request() and subscribe() bridge methods.');
  }

  const localListeners = new Map();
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
      bridge.request('media.readFrame', { fileId, frameNumber, ...options }),
    readMediaFrames: (fileId, frameNumbers, options = {}) =>
      bridge.request('media.readFrames', { fileId, frameNumbers, ...options }),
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

export const createElectronRuntimeAdapter = electron => {
  const remote = electron && (electron.remote || electron);
  const ipcRenderer = electron && electron.ipcRenderer;

  if (!remote || !remote.app || !remote.dialog || !remote.shell || !ipcRenderer ||
      typeof ipcRenderer.on !== 'function' || typeof ipcRenderer.send !== 'function') {
    throw new TypeError('The Electron runtime is missing app, dialog, shell, or ipcRenderer APIs.');
  }

  const app = remote.app;
  const dialog = remote.dialog;
  const shell = remote.shell;

  return Object.freeze({
    kind: 'electron',
    capabilities: Object.freeze({
      appInfo: true,
      dataDirectory: true,
      fileDialogs: true,
      securityScopedFileAccess: true,
      externalLinks: true,
      nativeEvents: true,
      legacyIPC: true,
    }),
    sendEvent: (event, ...args) =>
      Promise.resolve().then(() =>
        ipcRenderer.send('message-from-databaseWorkerWindow-to-mainWindow', event, ...args),
      ),
    openMediaSession: () => unsupported('Electron', 'media.openSession'),
    playbackURL: () => unsupported('Electron', 'media.playbackURL'),
    detectInOutPoints: () => unsupported('Electron', 'media.detectInOutPoints'),
    scanScenes: () => unsupported('Electron', 'media.scanScenes'),
    cancelSceneScan: () => unsupported('Electron', 'media.cancelSceneScan'),
    closeMediaSession: () => unsupported('Electron', 'media.closeSession'),
    closeAllMediaSessions: () => unsupported('Electron', 'media.closeAllSessions'),
    readMediaFrame: () => unsupported('Electron', 'media.readFrame'),
    readMediaFrames: () => unsupported('Electron', 'media.readFrames'),
    appInfo: () => Promise.resolve({
      name: app.getName(),
      version: app.getVersion(),
      platform: typeof process !== 'undefined' ? process.platform : 'unknown',
      architecture: typeof process !== 'undefined' ? process.arch : 'unknown',
      systemVersion: (() => {
        try {
          return typeof window !== 'undefined' && typeof window.require === 'function'
            ? window.require('os').release()
            : 'unknown';
        } catch (error) {
          return 'unknown';
        }
      })(),
      bridgeVersion: 1,
    }),
    dataDirectory: () => Promise.resolve({ path: app.getPath('userData') }),
    saveReduxState: (stateId, timeStamp, state) =>
      Promise.resolve(require('../utils/utilsForSqlite').updateReduxState({ stateId, timeStamp, state })),
    deleteReduxState: () => Promise.resolve().then(() => {
      const database = require('../utils/utilsForSqlite');
      database.deleteTableReduxState();
      database.createTableReduxState();
    }),
    deleteFrameScanTables: fileId =>
      Promise.resolve(require('../utils/utilsForSqlite').deleteTableFrameScanList(fileId)),
    insertFrameScanArray: (fileId, records) =>
      Promise.resolve(require('../utils/utilsForSqlite').insertFrameScanArray(fileId, records)),
    insertFaceScanArray: (fileId, records) =>
      Promise.resolve(require('../utils/utilsForSqlite').insertFaceScanArray(fileId, records)),
    getFrameScanByFileId: fileId =>
      Promise.resolve(require('../utils/utilsForSqlite').getFrameScanByFileId(fileId)),
    getFaceScanByFileId: (fileId, frameNumbers) =>
      Promise.resolve(require('../utils/utilsForSqlite').getFaceScanByFileId(fileId, frameNumbers)),
    getFrameScanCount: fileId =>
      Promise.resolve(require('../utils/utilsForSqlite').getFrameScanCount(fileId)),
    chooseVideos: async () => {
      const result = await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'] });
      const paths = result && Array.isArray(result.filePaths) ? result.filePaths : [];
      return paths.map(path => ({ name: fileNameFromPath(path), path }));
    },
    chooseMovieReplacement: async defaultPath => {
      const result = await dialog.showOpenDialog({
        title: 'Replace movie',
        defaultPath,
        buttonLabel: 'Replace with',
        filters: [{ name: 'All Files', extensions: ['*'] }],
        properties: ['openFile'],
      });
      const selectedPath = result && Array.isArray(result.filePaths) ? result.filePaths[0] : undefined;
      if (!selectedPath) return null;
      const stats = window.require('fs').statSync(selectedPath);
      return {
        name: fileNameFromPath(selectedPath),
        path: selectedPath,
        size: stats.size,
        lastModified: Date.parse(stats.mtime),
      };
    },
    chooseExportDirectory: async () => {
      const result = await dialog.showOpenDialog({ properties: ['openDirectory'] });
      const paths = result && Array.isArray(result.filePaths) ? result.filePaths : [];
      return paths.length > 0 ? { path: paths[0] } : null;
    },
    writeBase64File: () => unsupported('Electron', 'files.writeBase64File'),
    saveTextFile: async (id, defaultPath, text) => {
      const result = await dialog.showSaveDialog({
        defaultPath,
        buttonLabel: 'Export',
        showsTagField: false,
      });
      if (!result || result.canceled || !result.filePath) return null;
      ipcRenderer.send('send-save-json-to-file', id, result.filePath, text);
      return {
        saved: true,
        path: result.filePath,
        completionHandledByLegacyIPC: true,
      };
    },
    startFileAccess: path => Promise.resolve({ path, accessGranted: true }),
    stopFileAccess: path => Promise.resolve({ path, stopped: true }),
    revealInFinder: path => Promise.resolve(shell.showItemInFolder(path)),
    openInFinder: (path, isFolder = false) =>
      Promise.resolve().then(() =>
        isFolder ? shell.openItem(path) : shell.showItemInFolder(path),
      ),
    openExternal: url => Promise.resolve(shell.openExternal(url)),
    log: (level, message) => {
      const logger = console[level] || console.log;
      logger.call(console, message);
      return Promise.resolve({ logged: true });
    },
    subscribe: (channel, listener) => {
      const wrappedListener = (event, ...args) => listener(event, ...args);
      ipcRenderer.on(channel, wrappedListener);
      return () => {
        if (typeof ipcRenderer.removeListener === 'function') {
          ipcRenderer.removeListener(channel, wrappedListener);
        }
      };
    },
    sendIPC: (channel, ...args) => ipcRenderer.send(channel, ...args),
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

export const createRendererRuntimeAdapter = ({ nativeBridge, electron } = {}) => {
  if (nativeBridge && typeof nativeBridge.request === 'function' &&
      typeof nativeBridge.subscribe === 'function') {
    return createNativeRuntimeAdapter(nativeBridge);
  }
  if (electron) return createElectronRuntimeAdapter(electron);
  return createUnavailableRuntimeAdapter();
};

export const resolveRendererRuntimeAdapter = () => {
  if (typeof window === 'undefined') return createUnavailableRuntimeAdapter();

  const nativeBridge = window.MoviePrintNative;
  if (nativeBridge && typeof nativeBridge.request === 'function' &&
      typeof nativeBridge.subscribe === 'function') {
    return createNativeRuntimeAdapter(nativeBridge);
  }

  // Resolve Electron lazily so importing this module in WKWebView never imports it.
  if (typeof window.require === 'function') {
    try {
      return createElectronRuntimeAdapter(window.require('electron'));
    } catch (error) {
      void error;
    }
  }
  return createUnavailableRuntimeAdapter();
};