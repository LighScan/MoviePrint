import pathR from 'path';
import html2canvas from 'html2canvas';
import log from './logger';
import extract from 'png-chunks-extract';
import encode from 'png-chunks-encode';
import text from 'png-chunk-text';
import { getFilePathObject, getMimeType } from './utils';
import saveThumb from './saveThumb';
import { bytesToBase64 } from './bytesToBase64';
import { resolveRendererRuntimeAdapter } from './runtimeAdapter';
import {
  DEFAULT_MOVIEPRINT_BACKGROUND_COLOR,
  DEFAULT_MOVIEPRINT_NAME,
  DEFAULT_ALLTHUMBS_NAME,
  DEFAULT_OUTPUT_JPG_QUALITY,
  DEFAULT_THUMB_FORMAT,
  DEFAULT_THUMB_JPG_QUALITY,
} from './constants';

const platformRuntime = resolveRendererRuntimeAdapter();
const electron = platformRuntime.kind === 'electron' && typeof window !== 'undefined'
  ? window.require('electron')
  : undefined;
const ipcRenderer = electron && electron.ipcRenderer;
const app = electron && (electron.remote || electron).app;
const fsR = electron ? window.require('fs') : undefined;

const blobToBytes = blob => new Promise((resolve, reject) => {
  if (!blob) {
    reject(new Error('The MoviePrint canvas did not produce an image.'));
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    if (reader.readyState !== 2 || !reader.result) {
      reject(new Error('The MoviePrint image could not be read.'));
      return;
    }
    resolve(new Uint8Array(reader.result));
  };
  reader.onerror = () => reject(reader.error || new Error('The MoviePrint image could not be read.'));
  try {
    reader.readAsArrayBuffer(blob);
  } catch (error) {
    reject(error);
  }
});

const saveBlob = async (blob, sheetId, fileName, overwrite, dataToEmbed = undefined) => {
  let imageBytes = await blobToBytes(blob);

  // The original PNG tEXt chunks are kept intact; these are the metadata
  // fields MoviePrint reads again when the user imports the exported sheet.
  if (dataToEmbed !== undefined) {
    const { filePath, transformObject, columnCount, frameNumberArray, sceneArray } = dataToEmbed;
    const appInfo = platformRuntime.kind === 'native'
      ? await platformRuntime.appInfo()
      : { version: app.getVersion() };

    const version = text.encode('version', appInfo.version);
    const filePathChunk = text.encode('filePath', encodeURIComponent(filePath));
    const transformObjectChunk = text.encode('transformObject', JSON.stringify(transformObject));
    const columnCountChunk = text.encode('columnCount', columnCount);
    const frameNumberArrayChunk = text.encode('frameNumberArray', JSON.stringify(frameNumberArray));
    const sceneArrayChunk = text.encode('sceneArray', JSON.stringify(sceneArray));

    const sourceBuffer = typeof Buffer !== 'undefined' ? Buffer.from(imageBytes) : imageBytes;
    const chunks = extract(sourceBuffer);
    chunks.splice(-1, 0, version);
    chunks.splice(-1, 0, filePathChunk);
    chunks.splice(-1, 0, transformObjectChunk);
    chunks.splice(-1, 0, columnCountChunk);
    chunks.splice(-1, 0, frameNumberArrayChunk);
    chunks.splice(-1, 0, sceneArrayChunk);

    const encoded = encode(chunks);
    imageBytes = encoded instanceof Uint8Array ? encoded : Uint8Array.from(encoded);
  }

  if (platformRuntime.kind === 'native') {
    // Defer the "sheet saved" event until any requested individual frame
    // exports have completed. Individual frames report their own events.
    return platformRuntime.writeBase64File(
      sheetId,
      fileName,
      bytesToBase64(imageBytes),
      overwrite,
      false,
      false,
    );
  }

  if (!fsR || !ipcRenderer || typeof Buffer === 'undefined') {
    throw new Error('The Electron file writer is unavailable in this runtime.');
  }

  const buffer = Buffer.from(imageBytes);
  return new Promise((resolve, reject) => {
    fsR.writeFile(fileName, buffer, error => {
      if (error) {
        log.error(error);
        reject(error);
        return;
      }
      ipcRenderer.send('message-from-workerWindow-to-mainWindow', 'received-saved-file', sheetId, fileName);
      log.debug(`Saving ${JSON.stringify({ fileName, size: blob.size })}`);
      resolve({ saved: true, path: fileName });
    });
  });
};

const waitForImages = async node => {
  const images = Array.from(node.querySelectorAll('img'));
  await Promise.all(images.map(image => {
    if (image.complete) {
      if (image.naturalWidth > 0) return Promise.resolve();
      return Promise.reject(new Error('A contact-sheet thumbnail could not be loaded.'));
    }
    return new Promise((resolve, reject) => {
      image.addEventListener('load', resolve, { once: true });
      image.addEventListener('error', () => {
        reject(new Error('A contact-sheet thumbnail could not be loaded.'));
      }, { once: true });
    });
  }));
};

const canvasToBlob = (canvas, mimeType, quality) => new Promise((resolve, reject) => {
  if (!canvas || canvas.width <= 0 || canvas.height <= 0) {
    reject(new Error('The contact-sheet renderer returned an empty canvas.'));
    return;
  }

  if (typeof canvas.toBlob === 'function') {
    canvas.toBlob(blob => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('The contact-sheet image could not be encoded.'));
      }
    }, mimeType, quality);
    return;
  }

  try {
    const dataURL = canvas.toDataURL(mimeType, quality);
    const base64 = dataURL.split(',')[1];
    if (!base64) {
      throw new Error('The contact-sheet image could not be encoded.');
    }
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    resolve(new Blob([bytes], { type: mimeType }));
  } catch (error) {
    reject(error);
  }
});

const saveMoviePrint = (
  elementId,
  exportPath,
  file,
  sheetId,
  sheetName,
  scale,
  outputFormat,
  overwrite,
  saveIndividualThumbs = false,
  thumbs,
  dataToEmbed,
  backgroundColor = DEFAULT_MOVIEPRINT_BACKGROUND_COLOR,
  moviePrintName = DEFAULT_MOVIEPRINT_NAME,
  allThumbsName = DEFAULT_ALLTHUMBS_NAME,
  defaultOutputJpgQuality = DEFAULT_OUTPUT_JPG_QUALITY,
  defaultThumbFormat = DEFAULT_THUMB_FORMAT,
  defaultThumbJpgQuality = DEFAULT_THUMB_JPG_QUALITY,
) => {
  log.debug(file);
  const node = document.getElementById(elementId);
  if (!node) {
    return Promise.reject(new Error(`The MoviePrint export layout "${elementId}" is not available.`));
  }

  const { name: fileName, fps } = file;
  const frameNumber = undefined;
  const newFilePathObject = getFilePathObject(
    fileName,
    sheetName,
    frameNumber,
    moviePrintName,
    outputFormat,
    exportPath,
    overwrite,
    fps,
  );
  const newFilePathAndName = pathR.join(newFilePathObject.dir, newFilePathObject.base);
  const qualityArgument = defaultOutputJpgQuality / 100.0;

  // Preserve the original background colour and alpha handling for PNG/JPG.
  const passOnDataToEmbed = outputFormat === 'png' ? dataToEmbed : undefined;
  const backgroundColorDependentOnFormat = outputFormat === 'png'
    ? `rgba(${backgroundColor.r}, ${backgroundColor.g}, ${backgroundColor.b}, ${backgroundColor.a})`
    : `rgb(${backgroundColor.r}, ${backgroundColor.g}, ${backgroundColor.b})`;

  return waitForImages(node)
    .then(() => new Promise(resolve => {
      // Let WebKit finish the image and layout updates before taking the snapshot.
      window.requestAnimationFrame(() => window.requestAnimationFrame(resolve));
    }))
    .then(() => html2canvas(node, {
      backgroundColor: backgroundColorDependentOnFormat,
      allowTaint: true,
      // SVG foreignObject rendering is unreliable in WKWebView. Use html2canvas's
      // regular canvas renderer for the native app, while preserving Electron's
      // original rendering path.
      foreignObjectRendering: platformRuntime.kind !== 'native',
      scale,
      ...(platformRuntime.kind === 'native' && {
        onclone: clonedDocument => {
          // The live export stage is kept outside the visible window. Move only
          // its cloned copy into the viewport so WebKit does not clip the export.
          const stage = clonedDocument.getElementById('nativeMoviePrintExportStage');
          if (stage) {
            stage.style.position = 'fixed';
            stage.style.left = '0';
            stage.style.top = '0';
            stage.style.zIndex = '2147483647';
            stage.style.pointerEvents = 'none';
          }
        },
      }),
    }))
    .then(canvas => canvasToBlob(canvas, getMimeType(outputFormat), qualityArgument))
    .then(blob => saveBlob(blob, sheetId, newFilePathAndName, overwrite, passOnDataToEmbed))
    .then(async savedImage => {
      const savedPath = savedImage.path || newFilePathAndName;
      const newFilePathAndNameWithoutExtension = pathR.join(
        pathR.dirname(savedPath),
        pathR.basename(savedPath, pathR.extname(savedPath)),
      );

      // Keep individual-frame exports sequential in the native host. This
      // bounds open AVFoundation sessions and preserves the existing naming
      // template without competing with the large contact-sheet render.
      if (saveIndividualThumbs && Array.isArray(thumbs)) {
        for (const thumb of thumbs) {
          await Promise.resolve(saveThumb(
            file.path,
            file.useRatio,
            fileName,
            sheetName,
            thumb.frameNumber,
            allThumbsName,
            thumb.frameId,
            file.transformObject,
            newFilePathAndNameWithoutExtension,
            overwrite,
            defaultThumbFormat,
            defaultThumbJpgQuality,
            fps,
            platformRuntime.kind === 'native',
          ));
        }
      }

      if (platformRuntime.kind === 'native') {
        await platformRuntime.sendEvent(
          'received-saved-file',
          sheetId,
          savedImage.path || newFilePathAndName,
          false,
        );
      } else {
        ipcRenderer.send('message-from-workerWindow-to-workerWindow', 'action-saved-MoviePrint-done');
      }

      return savedImage;
    })
    .catch(error => {
      log.error('Could not export MoviePrint:', error);
      if (platformRuntime.kind === 'electron' && ipcRenderer) {
        ipcRenderer.send(
          'message-from-workerWindow-to-mainWindow',
          'received-saved-file-error',
          error && error.message ? error.message : String(error),
        );
        ipcRenderer.send('message-from-workerWindow-to-workerWindow', 'action-saved-MoviePrint-done');
      }
      throw error;
    });
};

export default saveMoviePrint;
