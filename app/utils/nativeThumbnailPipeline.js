export const blobFromBase64 = (base64, mimeType = 'image/jpeg') => {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mimeType });
};

// Read only the current sheet and file-list posters. IndexedDB retains all
// other frames until the user actually selects their sheet.
export const selectedFrameIds = ({ thumbs, allThumbs, file, files }) => Array.from(new Set([
  file && file.posterFrameId,
  ...(thumbs || []).map(thumb => thumb.frameId),
  ...(allThumbs || []).map(thumb => thumb.frameId),
  ...(files || []).map(item => item.posterFrameId),
].filter(Boolean)));

export const loadSelectedFrames = async (table, ids, publish, isCurrent) => {
  const missing = new Set();
  const readPage = async offset => {
    if (offset >= ids.length || !isCurrent()) return;
    const keys = ids.slice(offset, offset + 75);
    const rows = await table.bulkGet(keys);
    if (!isCurrent()) return;
    keys.forEach((key, index) => {
      if (!rows[index] || !rows[index].data) missing.add(key);
    });
    publish(rows.filter(row => row && row.data));
    if (offset + keys.length < ids.length) {
      await new Promise(resolve => { setTimeout(resolve, 0); });
      await readPage(offset + keys.length);
    }
  };
  await readPage(0);
  return missing;
};

export const posterSize = size => Math.min(960, Math.max(480, size || 960));

/**
 * Captures frames using the native decoder and writes them to MoviePrint's
 * existing IndexedDB cache, then emits events through the native renderer bridge.
 */
export const captureNativeThumbFrames = async ({
  file,
  sheetId,
  thumbIdArray,
  frameIdArray,
  frameNumberArray,
  frameSize,
  transformObject,
  platformRuntime,
  imageDB,
  createObjectURL = blob => URL.createObjectURL(blob),
  batchSize = 6,
}) => {
  if (
    !file ||
    !file.id ||
    !file.path ||
    !platformRuntime ||
    !imageDB ||
    thumbIdArray.length !== frameNumberArray.length ||
    frameIdArray.length !== frameNumberArray.length
  ) {
    throw new Error('MoviePrint thumbnail request is incomplete or its ID arrays are not aligned.');
  }
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new Error('MoviePrint thumbnail batch size must be a positive integer.');
  }

  if (!imageDB.isOpen()) {
    await imageDB.open();
  }
  await platformRuntime.openMediaSession(file.id, file.path);

  const frameNumberAndColorArray = [];
  const publishedFrameIds = new Set();
  let capturedCount = 0;
  let emptyCount = 0;
  const requestedCount = frameNumberArray.length;
  const failedFrames = [];

  const publishBatch = async rows => {
    // Dexie commits the batch together. Publish only after the cache is readable.
    if (rows.length) {
      if (typeof imageDB.frameList.bulkPut === 'function') {
        await imageDB.frameList.bulkPut(rows);
      } else {
        await Promise.all(rows.map(row => imageDB.frameList.put(row)));
      }
      await Promise.all(rows.map(row => {
        if (publishedFrameIds.has(row.frameId)) return undefined;
        publishedFrameIds.add(row.frameId);
        return platformRuntime.sendEvent('update-objectUrl', row.frameId, createObjectURL(row.data));
      }));
    }
  };

  for (let offset = 0; offset < frameNumberArray.length; offset += batchSize) {
    const batchFrameNumbers = frameNumberArray.slice(offset, offset + batchSize);
    const frames = await platformRuntime.readMediaFrames(file.id, batchFrameNumbers, {
      useRatio: file.useRatio,
      frameSize,
      imageFormat: 'jpg',
      jpegQuality: 95,
      delivery: 'resource',
      transformObject: file.transformObject || transformObject,
      useAspectRatio: false,
    });

    if (!Array.isArray(frames) || frames.length !== batchFrameNumbers.length) {
      throw new Error('The native media engine returned an incomplete thumbnail batch.');
    }

    const rows = [];
    for (let index = 0; index < frames.length; index += 1) {
      const frame = frames[index];
      const position = offset + index;
      const frameId = frameIdArray[position];
      const thumbId = thumbIdArray[position];
      const actualFrameNumber = Number.isInteger(frame.frameNumber)
        ? frame.frameNumber
        : batchFrameNumbers[index];
      const colorArray = Array.isArray(frame.colorArray) && frame.colorArray.length === 3
        ? frame.colorArray
        : [0, 0, 0];

      if (frame.blob || frame.base64) {
        const blob = frame.blob || blobFromBase64(frame.base64, frame.mimeType || 'image/jpeg');
        rows.push({ frameId, fileId: file.id, frameNumber: actualFrameNumber, data: blob });
        capturedCount += 1;
      } else {
        // Keep the Redux thumb entry even when a damaged frame cannot be decoded.
        // No cache row is written, so a later recapture can try that frame again.
        emptyCount += 1;
        failedFrames.push({
          frameNumber: batchFrameNumbers[index],
          message: frame.error || 'The native decoder returned no image data.',
        });
      }

      frameNumberAndColorArray.push({
        fileId: file.id,
        sheetId,
        thumbId,
        frameId,
        frameNumber: actualFrameNumber,
        colorArray,
      });
    }

    await publishBatch(rows);
  }

  if (frameNumberAndColorArray.length > 0) {
    await platformRuntime.sendEvent('update-frameNumber-and-colorArray', frameNumberAndColorArray);
  }
  if (failedFrames.length > 0) {
    const firstFailure = failedFrames[0].message;
    const message = capturedCount === 0
      ? 'MoviePrint could not decode any of the ' + requestedCount + ' requested thumbnails. ' + firstFailure
      : 'MoviePrint could not decode ' + emptyCount + ' of ' + requestedCount + ' thumbnails. The remaining thumbnails were loaded. ' + firstFailure;
    await platformRuntime.sendEvent('progressMessage', 'error', message, capturedCount === 0 ? 8000 : 5000);
  }
  await platformRuntime.sendEvent('finished-getting-thumbs', file.id, sheetId);

  return {
    requestedCount: frameNumberArray.length,
    capturedCount,
    emptyCount,
  };
};


/**
 * Refreshes the existing MoviePrint frame cache without changing Redux thumb IDs,
 * frame numbers, sheet membership or poster-frame identity.
 *
 * The old worker's recapture operation updates existing cache rows in place.
 * This native equivalent does the same, retaining the requested frame number
 * in IndexedDB even when AVFoundation reports a slightly different decoded frame.
 */
export const recaptureNativeFrames = async ({
  files,
  sheetsByFileId,
  frameSize,
  platformRuntime,
  imageDB,
  activeFileId,
  defaultTransformObject = {},
  createObjectURL = blob => URL.createObjectURL(blob),
  batchSize = 6,
  onProgress,
  onlyMissing = false,
  missingFrameIds,
  isCurrent = () => true,
}) => {
  if (
    !Array.isArray(files) ||
    !sheetsByFileId ||
    !platformRuntime ||
    !imageDB ||
    typeof platformRuntime.openMediaSession !== 'function' ||
    typeof platformRuntime.readMediaFrames !== 'function' ||
    typeof platformRuntime.readMediaFrame !== 'function' ||
    typeof platformRuntime.closeMediaSession !== 'function'
  ) {
    throw new Error('MoviePrint cache recapture request is incomplete.');
  }
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new Error('MoviePrint recapture batch size must be a positive integer.');
  }
  if (!imageDB.isOpen()) {
    await imageDB.open();
  }

  // Rebuild only frame IDs absent from the current WKWebView IndexedDB cache.
  let existingFrameIds;
  if (onlyMissing) {
    // Recheck the requested keys in case an import completed during startup.
    const keys = missingFrameIds
      ? await imageDB.frameList.where('frameId').anyOf(Array.from(missingFrameIds)).primaryKeys()
      : await imageDB.frameList.toCollection().primaryKeys();
    existingFrameIds = new Set(keys);
  }

  const objectUrlsByFrameId = {};
  const failedFiles = [];
  let requestedCount = 0;
  let capturedCount = 0;
  let emptyCount = 0;
  let processedFileCount = 0;

  const cacheFrame = async (frameId, fileId, frameNumber, frame) => {
    requestedCount += 1;
    if (!frame || (!frame.blob && !frame.base64)) {
      emptyCount += 1;
      return;
    }
    const blob = frame.blob || blobFromBase64(frame.base64, frame.mimeType || 'image/jpeg');
    await imageDB.frameList.put({ frameId, fileId, frameNumber, data: blob });
    if (existingFrameIds) existingFrameIds.add(frameId);
    if (!objectUrlsByFrameId[frameId]) {
      objectUrlsByFrameId[frameId] = createObjectURL(blob);
    }
    capturedCount += 1;
  };

  for (const file of files) {
    if (!isCurrent()) break;
    if (!file || !file.id || !file.path) {
      continue;
    }
    const sheetMap = sheetsByFileId[file.id];
    const sheets = sheetMap
      ? Object.values(sheetMap).filter(sheet => sheet && Array.isArray(sheet.thumbsArray))
      : [];
    // The legacy worker refreshes the poster from within the first sheet loop.
    // Keep poster recapture available for movies that do not have a sheet yet.
    if (sheets.length === 0 && !file.posterFrameId) {
      continue;
    }

    const sheetsWithThumbs = sheets.map(sheet => ({
      sheet,
      thumbs: sheet.thumbsArray.filter(
        thumb => thumb && thumb.frameId && Number.isInteger(thumb.frameNumber) &&
          (!existingFrameIds || !existingFrameIds.has(thumb.frameId)),
      ),
    }));
    const shouldCapturePoster = Boolean(
      file.posterFrameId && (!missingFrameIds || missingFrameIds.has(file.posterFrameId)) && (!existingFrameIds || !existingFrameIds.has(file.posterFrameId)),
    );
    const missingThumbCount = sheetsWithThumbs.reduce((total, item) => total + item.thumbs.length, 0);

    // Skip decoding entirely when this movie's WebKit cache is already complete.
    if (onlyMissing && missingThumbCount === 0 && !shouldCapturePoster) {
      processedFileCount += 1;
      if (typeof onProgress === 'function') {
        onProgress({ fileId: file.id, processedFileCount, totalFiles: files.length });
      }
      continue;
    }

    try {
      await platformRuntime.openMediaSession(file.id, file.path);
      for (const { thumbs } of sheetsWithThumbs) {
        for (let offset = 0; offset < thumbs.length; offset += batchSize) {
          if (!isCurrent()) break;
          const batch = thumbs.slice(offset, offset + batchSize);
          const frameNumbers = batch.map(thumb => thumb.frameNumber);
          const frames = await platformRuntime.readMediaFrames(file.id, frameNumbers, {
            useRatio: file.useRatio,
            frameSize,
            imageFormat: 'jpg',
            jpegQuality: 95,
            delivery: 'resource',
            transformObject: file.transformObject || defaultTransformObject,
            useAspectRatio: false,
          });
          if (!Array.isArray(frames) || frames.length !== batch.length) {
            throw new Error('The native media engine returned an incomplete recapture batch.');
          }
          for (let index = 0; index < batch.length; index += 1) {
            // Keep the existing requested frame number. The legacy recapture
            // worker replaces image bytes only; it does not rewrite Redux/cache indices.
            await cacheFrame(
              batch[index].frameId,
              file.id,
              batch[index].frameNumber,
              frames[index],
            );
          }
        }
      }

      if (isCurrent() && shouldCapturePoster && Number.isInteger(file.frameCount) && file.frameCount > 0) {
        const posterFrameNumber = Math.floor(file.frameCount / 2);
        const poster = await platformRuntime.readMediaFrame(file.id, posterFrameNumber, {
          useRatio: file.useRatio,
          frameSize: posterSize(frameSize),
          imageFormat: 'jpg',
          jpegQuality: 95,
          delivery: 'resource',
          transformObject: defaultTransformObject,
          useAspectRatio: false,
        });
        const existingPoster = typeof imageDB.frameList.get === 'function'
          ? await imageDB.frameList.get(file.posterFrameId)
          : undefined;
        await cacheFrame(
          file.posterFrameId,
          file.id,
          existingPoster && Number.isInteger(existingPoster.frameNumber)
            ? existingPoster.frameNumber
            : (poster && Number.isInteger(poster.frameNumber) ? poster.frameNumber + 1 : posterFrameNumber + 1),
          poster,
        );
      }

      processedFileCount += 1;
      if (typeof onProgress === 'function') {
        onProgress({ fileId: file.id, processedFileCount, totalFiles: files.length });
      }
    } catch (error) {
      failedFiles.push({
        fileId: file.id,
        fileName: file.name || file.path,
        message: error && error.message ? error.message : String(error),
      });
    } finally {
      if (file.id !== (typeof activeFileId === 'function' ? activeFileId() : activeFileId)) {
        try {
          await platformRuntime.closeMediaSession(file.id);
        } catch (_error) {
          // A failed cleanup must not hide the recapture result.
        }
      }
    }
  }

  return {
    requestedCount,
    capturedCount,
    emptyCount,
    processedFileCount,
    failedFiles,
    objectUrlsByFrameId,
  };
};
