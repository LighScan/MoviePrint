import {
  createElectronRuntimeAdapter,
  createNativeRuntimeAdapter,
  createRendererRuntimeAdapter,
} from './runtimeAdapter';

describe('runtimeAdapter', () => {
  it('prefers the native bridge when both runtimes are supplied', () => {
    const nativeBridge = { request: jest.fn(), subscribe: jest.fn() };
    const electron = {
      remote: { app: {}, dialog: {}, shell: {} },
      ipcRenderer: { on: jest.fn(), send: jest.fn() },
    };
    const runtime = createRendererRuntimeAdapter({ nativeBridge, electron });
    expect(runtime.kind).toBe('native');
    expect(runtime.capabilities.legacyIPC).toBe(false);
  });

  it('routes native requests and event subscriptions to the injected bridge', async () => {
    const unsubscribe = jest.fn();
    const bridge = {
      request: jest.fn().mockResolvedValue({ path: '/Movies' }),
      subscribe: jest.fn().mockReturnValue(unsubscribe),
    };
    const runtime = createNativeRuntimeAdapter(bridge);
    const listener = jest.fn();
    await expect(runtime.dataDirectory()).resolves.toEqual({ path: '/Movies' });
    expect(bridge.request).toHaveBeenCalledWith('app.dataDirectory');
    expect(runtime.subscribe('progress', listener)).toBe(unsubscribe);
    expect(bridge.subscribe).toHaveBeenCalledWith('progress', listener);
  });

  it('reads MoviePrint files and movie-file metadata through native services', async () => {
    const bridge = {
      request: jest.fn(method => {
        if (method === 'files.readMoviePrint') {
          return Promise.resolve({
            path: '/Exports/MoviePrint.png',
            fileExtension: 'png',
            textChunks: [{ keyword: 'filePath', text: '%2FMovies%2FExample.mov' }],
          });
        }
        if (method === 'files.getFileInfo') {
          return Promise.resolve({ size: 1234, lastModified: 1700000000000 });
        }
        return Promise.resolve(null);
      }),
      subscribe: jest.fn(),
    };
    const runtime = createNativeRuntimeAdapter(bridge);
    await expect(runtime.readMoviePrint()).resolves.toEqual({
      path: '/Exports/MoviePrint.png',
      fileExtension: 'png',
      textChunks: [{ keyword: 'filePath', text: '%2FMovies%2FExample.mov' }],
    });
    await expect(runtime.getFileInfo('/Movies/Example.mov')).resolves.toEqual({
      size: 1234,
      lastModified: 1700000000000,
    });
    expect(bridge.request).toHaveBeenNthCalledWith(1, 'files.readMoviePrint');
    expect(bridge.request).toHaveBeenNthCalledWith(2, 'files.getFileInfo', {
      path: '/Movies/Example.mov',
    });
  });

  it('exposes application identity and system metadata through both adapters', async () => {
    const nativeBridge = {
      request: jest.fn().mockResolvedValue({
        name: 'MoviePrint_v004',
        version: '0.3.0',
        platform: 'darwin',
        architecture: 'arm64',
        systemVersion: 'macOS 15.0',
        bridgeVersion: 1,
      }),
      subscribe: jest.fn(),
    };
    await expect(createNativeRuntimeAdapter(nativeBridge).appInfo()).resolves.toMatchObject({
      name: 'MoviePrint_v004',
      platform: 'darwin',
      architecture: 'arm64',
    });

    const electron = {
      remote: { app: {
        getName: () => 'MoviePrint_v004',
        getVersion: () => '0.2.23',
        getPath: () => '/Users/test/Library/Application Support/MoviePrint_v004',
      }, dialog: {}, shell: {} },
      ipcRenderer: { on: jest.fn(), send: jest.fn() },
    };
    const info = await createElectronRuntimeAdapter(electron).appInfo();
    expect(info).toMatchObject({
      name: 'MoviePrint_v004',
      version: '0.2.23',
      platform: process.platform,
      architecture: process.arch,
    });
    expect(typeof info.systemVersion).toBe('string');
  });

  it('dispatches renderer-originated events locally without a Swift bridge round-trip', async () => {
    const unsubscribeNative = jest.fn();
    const bridge = {
      request: jest.fn(),
      subscribe: jest.fn().mockReturnValue(unsubscribeNative),
    };
    const runtime = createNativeRuntimeAdapter(bridge);
    const listener = jest.fn();
    const unsubscribe = runtime.subscribe('update-objectUrl', listener);

    await expect(runtime.sendEvent('update-objectUrl', 'frame-1', 'blob:frame')).resolves.toEqual({
      emitted: true,
    });
    expect(listener).toHaveBeenCalledWith(
      { type: 'movieprint-native-event', name: 'update-objectUrl' },
      'frame-1',
      'blob:frame',
    );
    expect(bridge.request).not.toHaveBeenCalled();
    expect(bridge.subscribe).toHaveBeenCalledWith('update-objectUrl', listener);

    unsubscribe();
    expect(unsubscribeNative).toHaveBeenCalledTimes(1);
  });

  it('calls the native fade detector with the original threshold and search length', async () => {
    const bridge = {
      request: jest.fn().mockResolvedValue({ fadeInPoint: 18, fadeOutPoint: 921 }),
      subscribe: jest.fn(),
    };
    const runtime = createNativeRuntimeAdapter(bridge);
    await expect(runtime.detectInOutPoints('file-1', true, { searchLength: 300, threshold: 20 })).resolves.toEqual({
      fadeInPoint: 18,
      fadeOutPoint: 921,
    });
    expect(bridge.request).toHaveBeenCalledWith('media.detectInOutPoints', {
      fileId: 'file-1', useRatio: true, searchLength: 300, threshold: 20,
    });
  });

  it('requests a native playback URL scoped to an authorised MoviePrint file ID', async () => {
    const bridge = {
      request: jest.fn().mockResolvedValue({ url: 'movieprint-video://media/file-1' }),
      subscribe: jest.fn(),
    };
    const runtime = createNativeRuntimeAdapter(bridge);
    await expect(runtime.playbackURL('file-1', '/Movies/film.mkv')).resolves.toEqual({
      url: 'movieprint-video://media/file-1',
    });
    expect(bridge.request).toHaveBeenCalledWith('media.playbackURL', {
      fileId: 'file-1',
      filePath: '/Movies/film.mkv',
    });
  });

  it('opens native media sessions and returns decoded-frame descriptors', async () => {
    const bridge = {
      request: jest.fn().mockResolvedValue({
        requestedFrameNumber: 40,
        frameNumber: 40,
        width: 640,
        height: 360,
        base64: 'ZGF0YQ==',
        mimeType: 'image/jpeg',
      }),
      subscribe: jest.fn(),
    };
    const runtime = createNativeRuntimeAdapter(bridge);
    await runtime.openMediaSession('file-1', '/Movies/film.mp4');
    await runtime.readMediaFrame('file-1', 40, { frameSize: 640, useRatio: false });
    await runtime.closeMediaSession('file-1');
    expect(bridge.request).toHaveBeenNthCalledWith(1, 'media.openSession', {
      fileId: 'file-1', filePath: '/Movies/film.mp4',
    });
    expect(bridge.request).toHaveBeenNthCalledWith(2, 'media.readFrame', {
      fileId: 'file-1', frameNumber: 40, frameSize: 640, useRatio: false,
    });
    expect(bridge.request).toHaveBeenNthCalledWith(3, 'media.closeSession', { fileId: 'file-1' });
  });

  it('exposes native SQLite state, scan and face-query operations', async () => {
    const bridge = {
      request: jest.fn().mockResolvedValue([{ frameNumber: 12, differenceValue: 2.5 }]),
      subscribe: jest.fn(),
    };
    const runtime = createNativeRuntimeAdapter(bridge);

    await runtime.saveReduxState('1', '2026-12-27', '{"files":[]}');
    await runtime.deleteReduxState();
    await runtime.deleteFrameScanTables();
    await runtime.insertFrameScanArray('file-1', [{ frameNumber: 12, differenceValue: 2.5 }]);
    await runtime.insertFaceScanArray('file-1', [{ frameNumber: 12, faceCount: 0 }]);
    await runtime.getFrameScanByFileId('file-1');
    await runtime.getFaceScanByFileId('file-1', [12]);
    await runtime.getFrameScanCount('file-1');

    expect(bridge.request).toHaveBeenNthCalledWith(1, 'database.saveReduxState', {
      stateId: '1', timeStamp: '2026-12-27', state: '{"files":[]}',
    });
    expect(bridge.request).toHaveBeenNthCalledWith(2, 'database.deleteReduxState');
    expect(bridge.request).toHaveBeenNthCalledWith(3, 'database.deleteFrameScanTables', {});
    expect(bridge.request).toHaveBeenNthCalledWith(4, 'database.insertFrameScanArray', {
      fileId: 'file-1', records: [{ frameNumber: 12, differenceValue: 2.5 }],
    });
    expect(bridge.request).toHaveBeenNthCalledWith(7, 'database.getFaceScanByFileId', {
      fileId: 'file-1', frameNumbers: [12],
    });
    expect(bridge.request).toHaveBeenNthCalledWith(8, 'database.getFrameScanCount', { fileId: 'file-1' });
  });

  it('does not pretend that unimplemented legacy IPC works in the native host', async () => {
    const runtime = createNativeRuntimeAdapter({ request: jest.fn(), subscribe: jest.fn() });
    await expect(runtime.sendIPC('message-from-mainWindow-to-opencvWorkerWindow')).rejects.toThrow(
      'legacy IPC channel: message-from-mainWindow-to-opencvWorkerWindow',
    );
  });

  it('adapts Electron dialogs to the native bridge result shape', async () => {
    const dialog = {
      showOpenDialog: jest.fn()
        .mockResolvedValueOnce({
          canceled: false,
          filePaths: ['/Movies/One.mov', '/Movies/Two.mp4'],
        })
        .mockResolvedValueOnce({ canceled: false, filePaths: ['/Exports'] })
        .mockResolvedValueOnce({ canceled: true, filePaths: [] }),
    };
    const ipcRenderer = { on: jest.fn(), removeListener: jest.fn(), send: jest.fn() };
    const electron = {
      remote: {
        app: {
          getName: () => 'MoviePrint',
          getVersion: () => '0.2.23',
          getPath: () => '/Users/test/Library/Application Support/MoviePrint_v004',
        },
        dialog,
        shell: {
          openExternal: jest.fn().mockResolvedValue(undefined),
          openItem: jest.fn().mockReturnValue(true),
          showItemInFolder: jest.fn(),
        },
      },
      ipcRenderer,
    };
    const runtime = createElectronRuntimeAdapter(electron);
    await expect(runtime.chooseVideos()).resolves.toEqual([
      { name: 'One.mov', path: '/Movies/One.mov' },
      { name: 'Two.mp4', path: '/Movies/Two.mp4' },
    ]);
    await expect(runtime.chooseExportDirectory()).resolves.toEqual({ path: '/Exports' });
    await expect(runtime.chooseExportDirectory()).resolves.toBeNull();
    await expect(runtime.openExternal('https://movieprint.org/changelog')).resolves.toBeUndefined();
    expect(electron.remote.shell.openExternal).toHaveBeenCalledWith('https://movieprint.org/changelog');
    await expect(runtime.openInFinder('/Exports', true)).resolves.toBe(true);
    expect(electron.remote.shell.openItem).toHaveBeenCalledWith('/Exports');
    await expect(runtime.openInFinder('/Movies/One.mov', false)).resolves.toBeUndefined();
    expect(electron.remote.shell.showItemInFolder).toHaveBeenCalledWith('/Movies/One.mov');
  });

  it('saves JSON/EDL text through the legacy Electron file-writing channel', async () => {
    const dialog = {
      showSaveDialog: jest
        .fn()
        .mockResolvedValueOnce({ canceled: false, filePath: '/Exports/MoviePrint.edl' })
        .mockResolvedValueOnce({ canceled: true }),
    };
    const ipcRenderer = { on: jest.fn(), removeListener: jest.fn(), send: jest.fn() };
    const electron = {
      remote: { app: {}, dialog, shell: {} },
      ipcRenderer,
    };
    const runtime = createElectronRuntimeAdapter(electron);
    const result = await runtime.saveTextFile('sheet-1', '/Exports/MoviePrint.edl', 'TITLE: Film');
    expect(result).toEqual({
      saved: true,
      path: '/Exports/MoviePrint.edl',
      completionHandledByLegacyIPC: true,
    });
    expect(ipcRenderer.send).toHaveBeenCalledWith(
      'send-save-json-to-file',
      'sheet-1',
      '/Exports/MoviePrint.edl',
      'TITLE: Film',
    );
    await expect(runtime.saveTextFile('sheet-1', '/Exports/MoviePrint.edl', 'TITLE: Film')).resolves.toBeNull();
  });
  it('preserves Electron event arguments and provides an unsubscribe function', () => {
    const ipcRenderer = { on: jest.fn(), removeListener: jest.fn(), send: jest.fn() };
    const electron = { remote: { app: {}, dialog: {}, shell: {} }, ipcRenderer };
    const runtime = createElectronRuntimeAdapter(electron);
    const listener = jest.fn();
    const unsubscribe = runtime.subscribe('progress', listener);
    const wrappedListener = ipcRenderer.on.mock.calls[0][1];
    const event = { sender: 'test' };
    wrappedListener(event, 'file-1', 42);
    expect(listener).toHaveBeenCalledWith(event, 'file-1', 42);
    unsubscribe();
    expect(ipcRenderer.removeListener).toHaveBeenCalledWith('progress', wrappedListener);
  });
});