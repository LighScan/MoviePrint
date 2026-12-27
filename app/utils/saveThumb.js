import pathR from 'path';
import log from './logger';
import { DEFAULT_THUMB_JPG_QUALITY, DEFAULT_THUMB_FORMAT, TRANSFORMOBJECT_INIT } from './constants';
import { ensureDirectoryExistence, getFilePathObject } from './utils';
import { getBase64Object } from './utilsForOpencv';
import uuidV4 from 'uuid/v4';
import { resolveRendererRuntimeAdapter } from './runtimeAdapter';

const platformRuntime = resolveRendererRuntimeAdapter();
const electron = platformRuntime.kind === 'electron' ? window.require('electron') : undefined;
const ipcRenderer = electron ? electron.ipcRenderer : undefined;
const app = electron ? (electron.remote || electron).app : undefined;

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
  // The native runtime writes the captured bytes through the Swift file service;
  // the Electron branch below retains the original OpenCV/IPC implementation.
  if (platformRuntime.kind === 'native') {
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
          await platformRuntime.sendEvent('received-saved-file-error', 'Frame is empty');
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
  }

  // save thumbs in folder with the same name as moviePrint
  let newFolderName = app.getPath('desktop');
  if (saveToFolder) {
    newFolderName = saveToFolder;
    ensureDirectoryExistence(newFolderName);
  }

  const frameSize = 0; // save frame in original size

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

  const thumbFormatObject = {
    defaultThumbFormat,
    defaultThumbJpgQuality,
  };

  const base64Object = getBase64Object(
    filePath,
    fileUseRatio,
    [
      {
        frameId,
        frameNumber,
      },
    ],
    frameSize,
    transformObject,
    thumbFormatObject,
    true,
  );
  const base64 = base64Object[frameId];

  if (base64 === '') {
    ipcRenderer.send('message-from-workerWindow-to-mainWindow', 'received-saved-file-error', 'Frame is empty');
  } else {
    const buf = Buffer.from(base64, 'base64');

    ipcRenderer.send('send-save-file', frameId, newFilePathAndName, buf);
    log.debug(`Saving ${JSON.stringify({ newFilePathAndName, size: buf.length })}`);
  }
};

export default saveThumb;
