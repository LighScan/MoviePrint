import {
  isNativeBridgeAvailable,
  nativePlatform,
  nativeRequest,
  subscribeNativeEvent,
} from './nativeBridge';

describe('nativeBridge', () => {
  let originalBridgeDescriptor;

  beforeEach(() => {
    originalBridgeDescriptor = Object.getOwnPropertyDescriptor(window, 'MoviePrintNative');
    delete window.MoviePrintNative;
  });

  afterEach(() => {
    delete window.MoviePrintNative;
    if (originalBridgeDescriptor) {
      Object.defineProperty(window, 'MoviePrintNative', originalBridgeDescriptor);
    }
  });

  it('reports whether the Swift bridge is available', () => {
    expect(isNativeBridgeAvailable()).toBe(false);

    window.MoviePrintNative = { request: jest.fn() };

    expect(isNativeBridgeAvailable()).toBe(true);
  });

  it('forwards a request and its parameters to the Swift bridge', async () => {
    const request = jest.fn().mockResolvedValue([{ path: '/Movies/sample.mov' }]);
    window.MoviePrintNative = { request };

    await expect(nativeRequest('files.chooseVideos')).resolves.toEqual([
      { path: '/Movies/sample.mov' },
    ]);
    expect(request).toHaveBeenCalledWith('files.chooseVideos', {});
  });

  it('rejects instead of silently pretending a missing native service succeeded', async () => {
    await expect(nativeRequest('media.extractFrame', { frame: 10 })).rejects.toThrow(
      'MoviePrint native service "media.extractFrame" is not available in this runtime.',
    );
  });

  it('subscribes to native events and returns the bridge unsubscribe function', () => {
    const unsubscribe = jest.fn();
    const subscribe = jest.fn().mockReturnValue(unsubscribe);
    window.MoviePrintNative = { request: jest.fn(), subscribe };
    const listener = jest.fn();

    expect(subscribeNativeEvent('progress', listener)).toBe(unsubscribe);
    expect(subscribe).toHaveBeenCalledWith('progress', listener);
  });

  it('exposes convenience methods with stable bridge method names', async () => {
    const request = jest.fn().mockResolvedValue([]);
    window.MoviePrintNative = { request };

    await nativePlatform.appInfo();
    expect(request).toHaveBeenCalledWith('app.info', {});
    await nativePlatform.openMediaSession('file-1', '/Movies/film.mp4');
    expect(request).toHaveBeenCalledWith('media.openSession', {
      fileId: 'file-1',
      filePath: '/Movies/film.mp4',
    });
    await nativePlatform.readMediaFrame('file-1', 21, { frameSize: 480, imageFormat: 'jpg' });
    expect(request).toHaveBeenCalledWith('media.readFrame', {
      fileId: 'file-1',
      frameNumber: 21,
      frameSize: 480,
      imageFormat: 'jpg',
    });
    await nativePlatform.sendEvent('update-objectUrl', 'frame-1', 'blob:frame');
    expect(request).toHaveBeenCalledWith('app.emitEvent', {
      event: 'update-objectUrl',
      arguments: ['frame-1', 'blob:frame'],
    });

    await nativePlatform.saveReduxState('1', '2026-12-27', '{"files":[]}');
    expect(request).toHaveBeenCalledWith('database.saveReduxState', {
      stateId: '1',
      timeStamp: '2026-12-27',
      state: '{"files":[]}',
    });

    await nativePlatform.insertFrameScanArray('file-1', [{ frameNumber: 12, differenceValue: 3.5 }]);
    expect(request).toHaveBeenCalledWith('database.insertFrameScanArray', {
      fileId: 'file-1',
      records: [{ frameNumber: 12, differenceValue: 3.5 }],
    });

    await nativePlatform.getFaceScanByFileId('file-1', [12, 24]);
    expect(request).toHaveBeenCalledWith('database.getFaceScanByFileId', {
      fileId: 'file-1',
      frameNumbers: [12, 24],
    });

    await nativePlatform.chooseVideos();
    expect(request).toHaveBeenCalledWith('files.chooseVideos', {});

    await nativePlatform.readMoviePrint();
    expect(request).toHaveBeenCalledWith('files.readMoviePrint', {});

    await nativePlatform.getFileInfo('/Movies/Example.mov');
    expect(request).toHaveBeenCalledWith('files.getFileInfo', {
      path: '/Movies/Example.mov',
    });

    await nativePlatform.openExternal('https://movieprint.org/changelog');
    expect(request).toHaveBeenCalledWith('app.openExternal', {
      url: 'https://movieprint.org/changelog',
    });

    await nativePlatform.saveTextFile('sheet-1', '/Exports/MoviePrint.edl', 'TITLE: Film');
    expect(request).toHaveBeenCalledWith('files.saveTextFile', {
      id: 'sheet-1',
      defaultPath: '/Exports/MoviePrint.edl',
      text: 'TITLE: Film',
    });

    await nativePlatform.writeBase64File(
      'sheet-1', '/Exports/MoviePrint.png', 'cG5n', false, false,
    );
    expect(request).toHaveBeenCalledWith('files.writeBase64File', {
      id: 'sheet-1',
      path: '/Exports/MoviePrint.png',
      base64: 'cG5n',
      overwrite: false,
      isSingleThumb: false,
    });

    await nativePlatform.openInFinder('/Exports', true);
    expect(request).toHaveBeenCalledWith('files.openInFinder', {
      path: '/Exports',
      isFolder: true,
    });
  });
});
