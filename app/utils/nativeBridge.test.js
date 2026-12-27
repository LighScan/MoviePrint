import { isNativeBridgeAvailable, nativePlatform, nativeRequest } from './nativeBridge';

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

  it('exposes convenience methods with stable bridge method names', async () => {
    const request = jest.fn().mockResolvedValue([]);
    window.MoviePrintNative = { request };

    await nativePlatform.chooseVideos();
    expect(request).toHaveBeenCalledWith('files.chooseVideos', {});
  });
});
