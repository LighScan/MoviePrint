import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createElectronRuntimeAdapter,
  createNativeRuntimeAdapter,
  createRendererRuntimeAdapter,
  createUnavailableRuntimeAdapter,
} from '../app/utils/runtimeAdapter.js';

test('runtime selection prefers the Swift bridge when both environments are present', () => {
  const nativeBridge = { request() {}, subscribe() {} };
  const electron = { remote: { app: {}, dialog: {}, shell: {} }, ipcRenderer: {} };
  const runtime = createRendererRuntimeAdapter({ nativeBridge, electron });
  assert.equal(runtime.kind, 'native');
  assert.equal(runtime.capabilities.legacyIPC, false);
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