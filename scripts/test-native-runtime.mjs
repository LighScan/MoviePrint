import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createElectronRuntimeAdapter,
  createNativeRuntimeAdapter,
  createRendererRuntimeAdapter,
  createUnavailableRuntimeAdapter,
  subscribeNativeIPCEvent,
} from '../app/utils/runtimeAdapter.js';
import { resolveRuntimePaths } from '../app/utils/runtimePaths.js';

test('runtime selection prefers the Swift bridge when both environments are present', () => {
  const nativeBridge = { request() {}, subscribe() {} };
  const electron = { remote: { app: {}, dialog: {}, shell: {} }, ipcRenderer: {} };
  const runtime = createRendererRuntimeAdapter({ nativeBridge, electron });
  assert.equal(runtime.kind, 'native');
  assert.equal(runtime.capabilities.legacyIPC, false);
});

test('renderer-originated native events are dispatched locally without a Swift round-trip', async () => {
  const requests = [];
  const received = [];
  const runtime = createNativeRuntimeAdapter({
    request: async (method, parameters = {}) => {
      requests.push({ method, parameters });
      return {};
    },
    subscribe: () => () => {},
  });
  runtime.subscribe('update-objectUrl', (event, ...args) => received.push([event, ...args]));
  await runtime.sendEvent('update-objectUrl', 'frame-1', 'blob:frame');
  assert.deepEqual(requests, []);
  assert.deepEqual(received, [[
    { type: 'movieprint-native-event', name: 'update-objectUrl' },
    'frame-1',
    'blob:frame',
  ]]);
});

test('native IPC compatibility drops the bridge event envelope and preserves every payload argument', () => {
  const listeners = new Map();
  const nativeRuntime = {
    kind: 'native',
    subscribe(eventName, listener) {
      listeners.set(eventName, listener);
      return () => listeners.delete(eventName);
    },
  };
  const received = [];
  const unsubscribe = subscribeNativeIPCEvent(
    nativeRuntime,
    'update-objectUrl',
    (...args) => received.push(args),
  );
  const nativeEvent = { type: 'movieprint-native-event', name: 'update-objectUrl' };
  listeners.get('update-objectUrl')(nativeEvent, 'frame-1', 'blob:frame');

  assert.deepEqual(received, [[{ sender: null }, 'frame-1', 'blob:frame']]);
  assert.equal(typeof unsubscribe, 'function');
  unsubscribe();
  assert.equal(listeners.has('update-objectUrl'), false);
});

test('native SQLite operations keep the database bridge method contract', async () => {
  const calls = [];
  const runtime = createNativeRuntimeAdapter({
    request: async (method, parameters = {}) => {
      calls.push({ method, parameters });
      return method === 'database.getFrameScanCount' ? 42 : { saved: true };
    },
    subscribe: () => () => {},
  });

  await runtime.saveReduxState('1', '2026-12-27', '{"settings":{}}');
  await runtime.insertFrameScanArray('file-1', [{ frameNumber: 7, differenceValue: 3.2 }]);
  await runtime.insertFaceScanArray('file-1', [{ frameNumber: 7, faceCount: 0 }]);
  await runtime.getFrameScanByFileId('file-1');
  await runtime.getFaceScanByFileId('file-1', [7]);
  assert.equal(await runtime.getFrameScanCount('file-1'), 42);
  await runtime.deleteFrameScanTables();

  assert.deepEqual(calls, [
    { method: 'database.saveReduxState', parameters: { stateId: '1', timeStamp: '2026-12-27', state: '{"settings":{}}' } },
    { method: 'database.insertFrameScanArray', parameters: { fileId: 'file-1', records: [{ frameNumber: 7, differenceValue: 3.2 }] } },
    { method: 'database.insertFaceScanArray', parameters: { fileId: 'file-1', records: [{ frameNumber: 7, faceCount: 0 }] } },
    { method: 'database.getFrameScanByFileId', parameters: { fileId: 'file-1' } },
    { method: 'database.getFaceScanByFileId', parameters: { fileId: 'file-1', frameNumbers: [7] } },
    { method: 'database.getFrameScanCount', parameters: { fileId: 'file-1' } },
    { method: 'database.deleteFrameScanTables', parameters: {} },
  ]);
});

test('native fade detector preserves source settings and result shape', async () => {
  const calls = [];
  const runtime = createNativeRuntimeAdapter({
    request: async (method, parameters = {}) => {
      calls.push({ method, parameters });
      return { fadeInPoint: 18, fadeOutPoint: 921 };
    },
    subscribe: () => () => {},
  });
  assert.deepEqual(await runtime.detectInOutPoints('file-1', true, {
    searchLength: 300,
    threshold: 20,
  }), { fadeInPoint: 18, fadeOutPoint: 921 });
  assert.deepEqual(calls, [{
    method: 'media.detectInOutPoints',
    parameters: { fileId: 'file-1', useRatio: true, searchLength: 300, threshold: 20 },
  }]);
});

test('native batch frame request preserves ordering and render options', async () => {
  const calls = [];
  const runtime = createNativeRuntimeAdapter({
    request: async (method, parameters = {}) => {
      calls.push({ method, parameters });
      return parameters.frameNumbers.map(frameNumber => ({
        requestedFrameNumber: frameNumber,
        frameNumber,
        width: 640,
        height: 360,
        base64: 'ZGF0YQ==',
      }));
    },
    subscribe: () => () => {},
  });
  const result = await runtime.readMediaFrames('file-1', [3, 5, 7], {
    frameSize: 640,
    transformObject: { rotationFlag: 3 },
    useRatio: false,
  });
  assert.deepEqual(result.map(frame => frame.requestedFrameNumber), [3, 5, 7]);
  assert.deepEqual(calls, [{
    method: 'media.readFrames',
    parameters: {
      fileId: 'file-1',
      frameNumbers: [3, 5, 7],
      frameSize: 640,
      transformObject: { rotationFlag: 3 },
      useRatio: false,
    },
  }]);
});

test('native HTML5 playback returns only a host-authorised media URL', async () => {
  const calls = [];
  const runtime = createNativeRuntimeAdapter({
    request: async (method, parameters = {}) => {
      calls.push({ method, parameters });
      return { url: 'movieprint-video://media/file-1' };
    },
    subscribe: () => () => {},
  });
  assert.deepEqual(await runtime.playbackURL('file-1', '/Movies/film.mkv'), {
    url: 'movieprint-video://media/file-1',
  });
  assert.deepEqual(calls, [{
    method: 'media.playbackURL',
    parameters: { fileId: 'file-1', filePath: '/Movies/film.mkv' },
  }]);
});

test('native video session and frame requests preserve their payloads', async () => {
  const calls = [];
  const runtime = createNativeRuntimeAdapter({
    request: async (method, parameters = {}) => {
      calls.push({ method, parameters });
      if (method === 'media.openSession') {
        return { frameCount: 240, width: 1920, height: 1080, fps: 24, fourCC: 'avc1', duration: 10 };
      }
      if (method === 'media.readFrame') {
        return { frameNumber: 12, requestedFrameNumber: 12, width: 640, height: 360, base64: 'ZGF0YQ==' };
      }
      return { closed: true };
    },
    subscribe: () => () => {},
  });

  assert.deepEqual(await runtime.openMediaSession('file-1', '/Movies/film.mp4'), {
    frameCount: 240, width: 1920, height: 1080, fps: 24, fourCC: 'avc1', duration: 10,
  });
  assert.deepEqual(await runtime.readMediaFrame('file-1', 12, {
    useRatio: false,
    frameSize: 640,
    transformObject: { rotationFlag: 3 },
    imageFormat: 'jpg',
    jpegQuality: 90,
  }), {
    frameNumber: 12, requestedFrameNumber: 12, width: 640, height: 360, base64: 'ZGF0YQ==',
  });
  assert.deepEqual(calls, [
    { method: 'media.openSession', parameters: { fileId: 'file-1', filePath: '/Movies/film.mp4' } },
    { method: 'media.readFrame', parameters: {
      fileId: 'file-1', frameNumber: 12, useRatio: false, frameSize: 640,
      transformObject: { rotationFlag: 3 }, imageFormat: 'jpg', jpegQuality: 90,
    } },
  ]);
  await runtime.closeMediaSession('file-1');
  await runtime.closeAllMediaSessions();
});

test('native application metadata follows the legacy app-info contract', async () => {
  const calls = [];
  const runtime = createNativeRuntimeAdapter({
    request: async method => {
      calls.push(method);
      return {
        name: 'MoviePrint_v004',
        version: '0.3.0',
        platform: 'darwin',
        architecture: 'arm64',
        systemVersion: 'macOS 15.0',
        bridgeVersion: 1,
      };
    },
    subscribe: () => () => {},
  });
  assert.deepEqual(await runtime.appInfo(), {
    name: 'MoviePrint_v004',
    version: '0.3.0',
    platform: 'darwin',
    architecture: 'arm64',
    systemVersion: 'macOS 15.0',
    bridgeVersion: 1,
  });
  assert.deepEqual(calls, ['app.info']);
});

test('native Finder requests preserve folder versus file semantics', async () => {
  const requests = [];
  const bridge = {
    request: (method, parameters = {}) => {
      requests.push({ method, parameters });
      return Promise.resolve({ opened: true });
    },
    subscribe: () => () => {},
  };
  const runtime = createNativeRuntimeAdapter(bridge);

  await runtime.openInFinder('/Users/test/Exports', true);
  await runtime.openInFinder('/Movies/Example.mov', false);

  assert.deepEqual(requests, [
    { method: 'files.openInFinder', parameters: { path: '/Users/test/Exports', isFolder: true } },
    { method: 'files.openInFinder', parameters: { path: '/Movies/Example.mov', isFolder: false } },
  ]);
});

test('native movie picker passes selected file descriptors to the existing import contract', async () => {
  const selectedFiles = [{
    name: 'Example.mkv',
    path: '/Movies/Example.mkv',
    type: 'video/x-matroska',
    size: 123456,
    lastModified: 1700000000000,
  }];
  const bridge = {
    request: (method, parameters = {}) => {
      assert.equal(method, 'files.chooseVideos');
      assert.deepEqual(parameters, {});
      return Promise.resolve(selectedFiles);
    },
    subscribe: () => () => {},
  };
  const runtime = createNativeRuntimeAdapter(bridge);
  const files = await runtime.chooseVideos();
  assert.deepEqual(files, selectedFiles);
  assert.equal(typeof files[0].name, 'string');
  assert.equal(typeof files[0].path, 'string');
  assert.equal(typeof files[0].type, 'string');
  assert.equal(typeof files[0].size, 'number');
  assert.equal(typeof files[0].lastModified, 'number');
});
test('native movie replacement picker returns a file descriptor for the selected source', async () => {
  const selectedFile = {
    name: 'Replacement.mov',
    path: '/Movies/Replacement.mov',
    type: 'video/quicktime',
    size: 987654,
    lastModified: 1700000000000,
  };
  const calls = [];
  const runtime = createNativeRuntimeAdapter({
    request: async (method, parameters = {}) => {
      calls.push({ method, parameters });
      assert.equal(method, 'files.chooseMovieReplacement');
      assert.deepEqual(parameters, { defaultPath: '/Movies/Original.mov' });
      return selectedFile;
    },
    subscribe: () => () => {},
  });

  assert.deepEqual(await runtime.chooseMovieReplacement('/Movies/Original.mov'), selectedFile);
  assert.deepEqual(calls, [{
    method: 'files.chooseMovieReplacement',
    parameters: { defaultPath: '/Movies/Original.mov' },
  }]);
});

test('native MoviePrint import uses the structured PNG/JSON reader contract', async () => {
  const calls = [];
  const file = {
    path: '/Exports/MoviePrint.png',
    fileExtension: 'png',
    textChunks: [{ keyword: 'filePath', text: '%2FMovies%2FExample.mov' }],
  };
  const runtime = createNativeRuntimeAdapter({
    request: async (method, parameters = {}) => {
      calls.push({ method, parameters });
      if (method === 'files.readMoviePrint') return file;
      if (method === 'files.getFileInfo') return { size: 1234, lastModified: 1700000000000 };
      return null;
    },
    subscribe: () => () => {},
  });

  assert.deepEqual(await runtime.readMoviePrint(), file);
  assert.deepEqual(await runtime.getFileInfo('/Movies/Example.mov'), {
    size: 1234,
    lastModified: 1700000000000,
  });
  assert.deepEqual(calls, [
    { method: 'files.readMoviePrint', parameters: {} },
    { method: 'files.getFileInfo', parameters: { path: '/Movies/Example.mov' } },
  ]);
});

test('Electron Finder adapter keeps the original shell behaviour', async () => {
  const calls = [];
  const shell = {
    openItem: path => { calls.push(['openItem', path]); return true; },
    showItemInFolder: path => { calls.push(['showItemInFolder', path]); },
    openExternal: url => { calls.push(['openExternal', url]); return Promise.resolve(); },
  };
  const electron = {
    remote: { app: {}, dialog: {}, shell },
    ipcRenderer: { on() {}, send() {} },
  };
  const runtime = createElectronRuntimeAdapter(electron);

  assert.equal(await runtime.openInFinder('/Exports', true), true);
  assert.equal(await runtime.openInFinder('/Movies/Example.mov', false), undefined);
  assert.deepEqual(calls, [
    ['openItem', '/Exports'],
    ['showItemInFolder', '/Movies/Example.mov'],
  ]);

  await runtime.openExternal('https://movieprint.org/changelog');
  assert.deepEqual(calls[2], ['openExternal', 'https://movieprint.org/changelog']);
});

test('Electron export-folder selection normalizes selection and cancellation', async () => {
  const results = [
    { canceled: false, filePaths: ['/Users/test/Exports'] },
    { canceled: true, filePaths: [] },
  ];
  const runtime = createElectronRuntimeAdapter({
    remote: {
      app: {},
      dialog: { showOpenDialog: async () => results.shift() },
      shell: {},
    },
    ipcRenderer: { on() {}, send() {} },
  });

  assert.deepEqual(await runtime.chooseExportDirectory(), { path: '/Users/test/Exports' });
  assert.equal(await runtime.chooseExportDirectory(), null);
});
test('Electron text export uses the existing file writer and treats cancellation as no-op', async () => {
  const sends = [];
  const dialogResults = [
    { canceled: false, filePath: '/Exports/MoviePrint.edl' },
    { canceled: true },
  ];
  const runtime = createElectronRuntimeAdapter({
    remote: {
      app: {},
      dialog: { showSaveDialog: async () => dialogResults.shift() },
      shell: {},
    },
    ipcRenderer: { on() {}, send: (...args) => sends.push(args) },
  });
  const contents = 'TITLE: Film';
  assert.deepEqual(
    await runtime.saveTextFile('sheet-1', '/Exports/MoviePrint.edl', contents),
    { saved: true, path: '/Exports/MoviePrint.edl', completionHandledByLegacyIPC: true },
  );
  assert.deepEqual(sends, [[
    'send-save-json-to-file', 'sheet-1', '/Exports/MoviePrint.edl', contents,
  ]]);
  assert.equal(await runtime.saveTextFile('sheet-1', '/Exports/MoviePrint.edl', contents), null);
});

test('native text export forwards contents and path to the Swift service', async () => {
  const requests = [];
  const runtime = createNativeRuntimeAdapter({
    request: (method, parameters) => {
      requests.push({ method, parameters });
      return Promise.resolve({ saved: true, path: '/Exports/MoviePrint.json' });
    },
    subscribe: () => () => {},
  });
  const contents = '{"movie":"Film"}';
  assert.deepEqual(
    await runtime.saveTextFile('sheet-7', '/Exports/MoviePrint.json', contents),
    { saved: true, path: '/Exports/MoviePrint.json' },
  );
  assert.deepEqual(requests, [{
    method: 'files.saveTextFile',
    parameters: { id: 'sheet-7', defaultPath: '/Exports/MoviePrint.json', text: contents },
  }]);
});
test('Electron event subscriptions preserve arguments and detach cleanly', () => {
  const listeners = new Map();
  const ipcRenderer = {
    on: (name, listener) => listeners.set(name, listener),
    removeListener: (name, listener) => {
      if (listeners.get(name) === listener) listeners.delete(name);
    },
    send() {},
  };
  const runtime = createElectronRuntimeAdapter({
    remote: { app: {}, dialog: {}, shell: {} },
    ipcRenderer,
  });
  const received = [];
  const unsubscribe = runtime.subscribe('progress', (...args) => received.push(args));
  const electronEvent = { sender: 'test' };
  listeners.get('progress')(electronEvent, 'file-1', 42);
  assert.deepEqual(received, [[electronEvent, 'file-1', 42]]);
  unsubscribe();
  assert.equal(listeners.has('progress'), false);
});

test('unimplemented browser operations fail explicitly', async () => {
  const runtime = createUnavailableRuntimeAdapter();
  await assert.rejects(runtime.openInFinder('/Exports', true), /files\.openInFinder/);
});

test('runtime path helper keeps native and Electron data folders compatible', () => {
  const native = resolveRuntimePaths({
    nativePaths: { desktop: '/Users/test/Desktop', userData: '/Users/test/Library/Application Support/MoviePrint_v004' },
    getPath: () => { throw new Error('Electron lookup must not run for native paths'); },
  });
  assert.equal(native.source, 'native');
  assert.equal(native.userData, '/Users/test/Library/Application Support/MoviePrint_v004');

  const electronPaths = resolveRuntimePaths({
    getPath: name => name === 'desktop' ? '/Users/test/Desktop' : '/Users/test/Library/Application Support/MoviePrint_v004',
  });
  assert.equal(electronPaths.source, 'electron');
  assert.equal(electronPaths.desktop, native.desktop);
});


test('native scene scan preserves the selected shot-detection method and options', async () => {
  const calls = [];
  const runtime = createNativeRuntimeAdapter({
    request: async (method, parameters = {}) => {
      calls.push({ method, parameters });
      if (method === 'media.scanScenes') {
        return { cancelled: false, frameCount: 900, savedFrameMetrics: 900 };
      }
      return { cancelled: true };
    },
    subscribe: () => () => {},
  });

  assert.deepEqual(await runtime.scanScenes(
    'file-1',
    '/Movies/Example.mov',
    true,
    6,
    'sheet-1',
    { rotationFlag: 3, cropTop: 4 },
    'histogram',
  ), {
    cancelled: false,
    frameCount: 900,
    savedFrameMetrics: 900,
  });
  assert.deepEqual(await runtime.cancelSceneScan('file-1'), { cancelled: true });
  assert.deepEqual(calls, [
    {
      method: 'media.scanScenes',
      parameters: {
        fileId: 'file-1',
        filePath: '/Movies/Example.mov',
        useRatio: true,
        threshold: 6,
        sheetId: 'sheet-1',
        transformObject: { rotationFlag: 3, cropTop: 4 },
        detectionMethod: 'histogram',
      },
    },
    { method: 'media.cancelSceneScan', parameters: { fileId: 'file-1' } },
  ]);
});


test('native frame export writes the requested image path and preserves overwrite choice', async () => {
  const calls = [];
  const runtime = createNativeRuntimeAdapter({
    request: async (method, parameters = {}) => {
      calls.push({ method, parameters });
      return { saved: true, path: parameters.path };
    },
    subscribe: () => () => {},
  });
  assert.deepEqual(await runtime.writeBase64File(
    'frame-1',
    '/Users/test/Desktop/Frame.jpg',
    'aGVsbG8=',
    true,
  ), {
    saved: true,
    path: '/Users/test/Desktop/Frame.jpg',
  });
  assert.deepEqual(calls, [{
    method: 'files.writeBase64File',
    parameters: {
      id: 'frame-1',
      path: '/Users/test/Desktop/Frame.jpg',
      base64: 'aGVsbG8=',
      overwrite: true,
      isSingleThumb: true,
      emitSavedEvent: true,
    },
  }]);
});


test('native MoviePrint sheet writes are not marked as individual thumbnails', async () => {
  const requests = [];
  const runtime = createNativeRuntimeAdapter({
    request: async (method, parameters = {}) => {
      requests.push({ method, parameters });
      return { saved: true, path: parameters.path };
    },
    subscribe: () => () => {},
  });
  await runtime.writeBase64File(
    'sheet-1',
    '/Exports/MoviePrint.png',
    'cG5n',
    false,
    false,
  );
  assert.deepEqual(requests, [{
    method: 'files.writeBase64File',
    parameters: {
      id: 'sheet-1',
      path: '/Exports/MoviePrint.png',
      base64: 'cG5n',
      overwrite: false,
      isSingleThumb: false,
      emitSavedEvent: true,
    },
  }]);
});


test('native sheet image writes can defer the saved event until the whole export completes', async () => {
  const requests = [];
  const runtime = createNativeRuntimeAdapter({
    request: async (method, parameters = {}) => {
      requests.push({ method, parameters });
      return { saved: true, path: parameters.path };
    },
    subscribe: () => () => {},
  });
  await runtime.writeBase64File(
    'sheet-2', '/Exports/Print.png', 'cG5n', false, false, false,
  );
  assert.deepEqual(requests[0], {
    method: 'files.writeBase64File',
    parameters: {
      id: 'sheet-2',
      path: '/Exports/Print.png',
      base64: 'cG5n',
      overwrite: false,
      isSingleThumb: false,
      emitSavedEvent: false,
    },
  });
});
