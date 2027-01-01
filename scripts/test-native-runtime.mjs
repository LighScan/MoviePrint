import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createNativeRuntimeAdapter,
  createRendererRuntimeAdapter,
  createUnavailableRuntimeAdapter,
  subscribeNativeIPCEvent,
} from '../app/utils/runtimeAdapter.js';
import { resolveRuntimePaths } from '../app/utils/runtimePaths.js';

test('runtime selection requires the Swift native bridge', () => {
  const nativeBridge = { request() {}, subscribe() {} };
  const runtime = createRendererRuntimeAdapter({ nativeBridge });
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


test('unimplemented browser operations fail explicitly', async () => {
  const runtime = createUnavailableRuntimeAdapter();
  await assert.rejects(runtime.openInFinder('/Exports', true), /files\.openInFinder/);
});

test('runtime path helper requires native Desktop and app-data locations', () => {
  const native = resolveRuntimePaths({
    nativePaths: {
      desktop: '/Users/test/Desktop',
      userData: '/Users/test/Library/Application Support/MoviePrint_v5',
    },
  });
  assert.equal(native.source, 'native');
  assert.equal(native.desktop, '/Users/test/Desktop');
  assert.equal(native.userData, '/Users/test/Library/Application Support/MoviePrint_v5');
  assert.throws(() => resolveRuntimePaths({}), /could not resolve/);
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

test('frame and save events reach the UI across modules only on the same bridge', async () => {
  const nativeBridge = { request() {}, subscribe() {} };
  const ui = createRendererRuntimeAdapter({ nativeBridge });
  const frames = createRendererRuntimeAdapter({ nativeBridge });
  const exporter = createRendererRuntimeAdapter({ nativeBridge });
  const otherWindow = createRendererRuntimeAdapter({ nativeBridge: { ...nativeBridge } });
  const received = [];
  const unsubscribe = subscribeNativeIPCEvent(ui, 'update-objectUrl', (_, ...args) => received.push(args));
  subscribeNativeIPCEvent(ui, 'received-saved-file', (_, ...args) => received.push(args));
  await Promise.all([
    frames.sendEvent('update-objectUrl', 'first', 'blob:1'),
    frames.sendEvent('update-objectUrl', 'second', 'blob:2'),
  ]);
  unsubscribe();
  await frames.sendEvent('update-objectUrl', 'ignored', 'blob:3');
  await otherWindow.sendEvent('received-saved-file', 'other', '/other.jpg', false);
  await exporter.sendEvent('received-saved-file', 'sheet', '/sheet.jpg', false);
  assert.deepEqual(received, [['first', 'blob:1'], ['second', 'blob:2'], ['sheet', '/sheet.jpg', false]]);
});

test('native image delivery returns binary blobs and retries unavailable resources inline', async t => {
  const calls = [];
  const resourceURL = 'movieprint-frame://image/00000000-0000-0000-0000-000000000001';
  const runtime = createNativeRuntimeAdapter({
    subscribe() {},
    async request(method, options) {
      calls.push({ method, options });
      if (!options.delivery) return { base64: 'ZGF0YQ==' };
      return [{ requestedFrameNumber: 23, resourceURL, mimeType: 'image/jpeg' }];
    },
  });
  const fetchMock = t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, resourceURL);
    return new Response('jpeg', { headers: { 'Content-Type': 'image/jpeg' } });
  });
  const options = { delivery: 'resource', frameSize: 640 };
  const [frame] = await runtime.readMediaFrames('movie', [23], options);
  assert.equal(await frame.blob.text(), 'jpeg');
  assert.equal(frame.base64, undefined);
  fetchMock.mock.mockImplementation(async () => new Response(null, { status: 404 }));
  const [retry] = await runtime.readMediaFrames('movie', [23], options);
  assert.equal(retry.base64, 'ZGF0YQ==');
  assert.deepEqual(calls[2], {
    method: 'media.readFrame', options: { fileId: 'movie', frameNumber: 23, frameSize: 640 },
  });
  await runtime.readMediaFrame('movie', 24, options);
  assert.equal(calls[3].options.delivery, undefined);
});
