import {
  createNativeRuntimeAdapter,
  createRendererRuntimeAdapter,
  createUnavailableRuntimeAdapter,
} from './runtimeAdapter';

describe('native runtime adapter', () => {
  it('selects the native bridge when supplied', () => {
    const nativeBridge = { request: jest.fn(), subscribe: jest.fn() };
    expect(createRendererRuntimeAdapter({ nativeBridge }).kind).toBe('native');
  });

  it('uses the unavailable adapter when no native bridge is present', () => {
    expect(createRendererRuntimeAdapter().kind).toBe('browser');
    expect(createUnavailableRuntimeAdapter().capabilities.legacyIPC).toBe(false);
  });

  it('routes native requests and event subscriptions to the bridge', async () => {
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

  it('dispatches renderer-originated events locally without a host round-trip', async () => {
    const bridge = { request: jest.fn(), subscribe: jest.fn() };
    const runtime = createNativeRuntimeAdapter(bridge);
    const listener = jest.fn();
    runtime.subscribe('update-objectUrl', listener);

    await expect(runtime.sendEvent('update-objectUrl', 'frame-1', 'blob:frame')).resolves.toEqual({
      emitted: true,
    });
    expect(listener).toHaveBeenCalledWith(
      { type: 'movieprint-native-event', name: 'update-objectUrl' },
      'frame-1',
      'blob:frame',
    );
    expect(bridge.request).not.toHaveBeenCalled();
  });

  it('exposes native media, database and file operations', async () => {
    const bridge = {
      request: jest.fn().mockResolvedValue({ saved: true }),
      subscribe: jest.fn(),
    };
    const runtime = createNativeRuntimeAdapter(bridge);

    await runtime.openMediaSession('file-1', '/Movies/film.mp4');
    await runtime.readMediaFrames('file-1', [1, 2], { frameSize: 640 });
    await runtime.getFrameScanByFileId('file-1');
    await runtime.writeBase64File('sheet-1', '/Exports/sheet.jpg', 'ZGF0YQ==');

    expect(bridge.request).toHaveBeenNthCalledWith(1, 'media.openSession', {
      fileId: 'file-1', filePath: '/Movies/film.mp4',
    });
    expect(bridge.request).toHaveBeenNthCalledWith(2, 'media.readFrames', {
      fileId: 'file-1', frameNumbers: [1, 2], frameSize: 640,
    });
    expect(bridge.request).toHaveBeenNthCalledWith(3, 'database.getFrameScanByFileId', {
      fileId: 'file-1',
    });
    expect(bridge.request).toHaveBeenNthCalledWith(4, 'files.writeBase64File', {
      id: 'sheet-1',
      path: '/Exports/sheet.jpg',
      base64: 'ZGF0YQ==',
      overwrite: false,
      isSingleThumb: true,
      emitSavedEvent: true,
    });
  });

  it('rejects legacy IPC instead of pretending it is supported', async () => {
    const runtime = createNativeRuntimeAdapter({ request: jest.fn(), subscribe: jest.fn() });
    await expect(runtime.sendIPC('old-worker-channel')).rejects.toThrow('legacy IPC channel: old-worker-channel');
  });
});
