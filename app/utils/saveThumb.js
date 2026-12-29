import pathR from 'path';
import log from './logger';
import { DEFAULT_THUMB_JPG_QUALITY, DEFAULT_THUMB_FORMAT, TRANSFORMOBJECT_INIT } from './constants';
import { getFilePathObject } from './utils';
import { v4 as uuidV4 } from 'uuid';
import { resolveRendererRuntimeAdapter } from './runtimeAdapter';

const platformRuntime = resolveRendererRuntimeAdapter();
const saveThumb = (
  filePath,
  fileUseRatio,
  movieFileName,
  sheetName,
  frameNumber,
  fileNameTemplate,
  frameId,
  transformObject,
  saveToFolder = '',
  overwrite = false,
  defaultThumbFormat = DEFAULT_THUMB_FORMAT,
  defaultThumbJpgQuality = DEFAULT_THUMB_JPG_QUALITY,
  fps = 25,
  throwOnError = false,
) => {
  if (platformRuntime.kind !== 'native') {
    return Promise.reject(new Error('MoviePrint frame export requires the native macOS media service.'));
  }

  return (async () => {
      const desktopPath = window.MoviePrintNativePaths && window.MoviePrintNativePaths.desktop;
      const newFolderName = saveToFolder || desktopPath;
      if (!newFolderName) {
        throw new Error('MoviePrint could not resolve the Desktop or export folder.');
      }
      const newFilePathObject = getFilePathObject(
        movieFileName,
        sheetName,
        frameNumber,
        fileNameTemplate,
        defaultThumbFormat,
        newFolderName,
        overwrite,
        fps,
      );
      const newFilePathAndName = pathR.join(newFilePathObject.dir, newFilePathObject.base);
      const sessionId = `save-thumb-${uuidV4()}`;
      try {
        await platformRuntime.openMediaSession(sessionId, filePath);
        const captured = await platformRuntime.readMediaFrame(sessionId, frameNumber, {
          useRatio: fileUseRatio,
          frameSize: 0,
          imageFormat: defaultThumbFormat,
          jpegQuality: defaultThumbJpgQuality,
          transformObject: transformObject || TRANSFORMOBJECT_INIT,
          useAspectRatio: true,
        });
        if (!captured || !captured.base64) {
          const emptyFrameError = new Error('Frame is empty');
          if (throwOnError) {
            throw emptyFrameError;
          }
          await platformRuntime.sendEvent('received-saved-file-error', emptyFrameError.message);
          return null;
        }
        const result = await platformRuntime.writeBase64File(
          frameId,
          newFilePathAndName,
          captured.base64,
          overwrite,
        );
        log.debug(`Saving ${JSON.stringify({
          newFilePathAndName: result.path || newFilePathAndName,
          size: Math.ceil(captured.base64.length * 3 / 4),
        })}`);
        return result;
      } catch (error) {
        const message = error && error.message ? error.message : String(error);
        log.error('Could not save the selected frame natively:', error);
        if (throwOnError) {
          throw error;
        }
        try {
          await platformRuntime.sendEvent('received-saved-file-error', message);
        } catch (eventError) {
          log.error('Could not report the native frame-save error:', eventError);
        }
        return null;
      } finally {
        await platformRuntime.closeMediaSession(sessionId).catch(error => {
          log.debug('Could not close the temporary frame-save media session:', error);
        });
      }
  })();
};

export default saveThumb;
