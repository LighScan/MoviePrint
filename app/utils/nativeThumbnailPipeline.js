const blobFromBase64 = (base64, mimeType = 'image/jpeg') => {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mimeType });
};

/**
 * Captures frames using the native decoder and writes them to MoviePrint's
 * existing IndexedDB cache. It deliberately sends the same renderer events as
 * the Electron worker/database-worker pair.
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
  const objectURLsByFrameId = new Map();
  let capturedCount = 0;
  let emptyCount = 0;

  for (let offset = 0; offset < frameNumberArray.length; offset += batchSize) {
    const batchFrameNumbers = frameNumberArray.slice(offset, offset + batchSize);
    const frames = await platformRuntime.readMediaFrames(file.id, batchFrameNumbers, {
      useRatio: file.useRatio,
      frameSize,
      imageFormat: 'jpg',
      jpegQuality: 90,
      transformObject: file.transformObject || transformObject,
      useAspectRatio: false,
    });

    if (!Array.isArray(frames) || frames.length !== batchFrameNumbers.length) {
      throw new Error('The native media engine returned an incomplete thumbnail batch.');
    }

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

      if (frame.base64) {
        const blob = blobFromBase64(frame.base64, frame.mimeType || 'image/jpeg');
        await imageDB.frameList.put({
          frameId,
          fileId: file.id,
          frameNumber: actualFrameNumber,
          data: blob,
        });

        if (!objectURLsByFrameId.has(frameId)) {
          objectURLsByFrameId.set(frameId, createObjectURL(blob));
        }
        capturedCount += 1;
      } else {
        // Keep the Redux thumb entry even when a damaged frame cannot be decoded.
        // No cache row is written, so a later recapture can try that frame again.
        emptyCount += 1;
      }

      frameNumberAndColorArray.push({
        fileId: file.id,
        sheetId,
        thumbId,
        frameNumber: actualFrameNumber,
        colorArray,
      });
    }
  }

  for (const [frameId, objectUrl] of objectURLsByFrameId.entries()) {
    await platformRuntime.sendEvent('update-objectUrl', frameId, objectUrl);
  }
  if (frameNumberAndColorArray.length > 0) {
    await platformRuntime.sendEvent('update-frameNumber-and-colorArray', frameNumberAndColorArray);
  }
  await platformRuntime.sendEvent('finished-getting-thumbs', file.id, sheetId);

  return {
    requestedCount: frameNumberArray.length,
    capturedCount,
    emptyCount,
  };
};
