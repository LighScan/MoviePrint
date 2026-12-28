/**
 * Browser-side face analysis for the native macOS host.
 * Uses the original face-api.js models and persisted descriptor schema.
 */
const roundNumber = (number, decimals = 2) =>
  Math.round(number * 10 ** decimals + Number.EPSILON) / 10 ** decimals;

const imageFromBase64 = (base64, mimeType = 'image/jpeg') => new Promise((resolve, reject) => {
  if (typeof Image === 'undefined') {
    reject(new Error('The MoviePrint face analyser requires a browser image decoder.'));
    return;
  }
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error('A captured movie frame could not be decoded for face analysis.'));
  image.src = 'data:' + mimeType + ';base64,' + base64;
});

const defaultYieldControl = () => new Promise(resolve => setTimeout(resolve, 0));

export const resolveNativeFaceOccurrences = (
  faceScanArray,
  frameNumber,
  uniquenessThreshold,
  matcher,
) => {
  if (typeof matcher !== 'function') {
    throw new TypeError('A face occurrence matcher is required.');
  }
  const matcherInput = Array.isArray(faceScanArray)
    ? faceScanArray.filter(frame => (
      frame && (frame.faceCount === 0 || Array.isArray(frame.facesArray))
    ))
    : [];
  const result = matcher(matcherInput, frameNumber, uniquenessThreshold);
  if (
    !result ||
    Array.isArray(result) ||
    !result.faceIdOfOrigin ||
    !Array.isArray(result.foundFrames) ||
    result.foundFrames.length === 0
  ) {
    return null;
  }
  return result;
};

export const createNativeFaceScanner = ({
  faceApi,
  createFaceId,
  createImage = imageFromBase64,
  getWeightsUri = () => new URL('./dist/weights/', window.location.href).href,
  yieldControl = defaultYieldControl,
} = {}) => {
  if (!faceApi || !faceApi.nets || typeof faceApi.detectAllFaces !== 'function') {
    throw new TypeError('The native face scanner requires face-api.js.');
  }
  if (typeof createFaceId !== 'function') {
    throw new TypeError('The native face scanner requires a face ID generator.');
  }

  let modelLoadPromise;
  const activeScans = new Map();

  const loadModels = async () => {
    if (!modelLoadPromise) {
      modelLoadPromise = (async () => {
        const weightsUri = getWeightsUri();
        const networks = [
          faceApi.nets.ssdMobilenetv1,
          faceApi.nets.faceLandmark68Net,
          faceApi.nets.ageGenderNet,
          faceApi.nets.faceRecognitionNet,
        ];
        if (networks.some(network => !network || typeof network.loadFromUri !== 'function')) {
          throw new Error('A required MoviePrint face-analysis model is unavailable.');
        }
        await Promise.all(networks.map(network => network.loadFromUri(weightsUri)));
        return weightsUri;
      })().catch(error => {
        modelLoadPromise = undefined;
        throw error;
      });
    }
    return modelLoadPromise;
  };

  const cancel = fileId => {
    const active = activeScans.get(fileId);
    if (!active) return false;
    active.cancelled = true;
    return true;
  };

  const scan = async ({
    file,
    frameNumbers,
    platformRuntime,
    activeFileId,
    sheetId,
    faceSortMethod,
    updateSheet = false,
    transformObject,
    frameSize = 720,
    defaultFaceConfidenceThreshold = 70,
    defaultFaceSizeThreshold = 10,
    onProgress = () => {},
  } = {}) => {
    if (!file || !file.id || !file.path || !Number.isInteger(file.frameCount) || file.frameCount < 1) {
      throw new Error('A valid MoviePrint source movie is required for face analysis.');
    }
    if (!Array.isArray(frameNumbers) || !platformRuntime ||
        typeof platformRuntime.openMediaSession !== 'function' ||
        typeof platformRuntime.readMediaFrame !== 'function' ||
        typeof platformRuntime.insertFaceScanArray !== 'function' ||
        typeof platformRuntime.sendEvent !== 'function') {
      throw new Error('The native face-analysis request is incomplete.');
    }
    if (!Number.isFinite(frameSize) || frameSize < 1) {
      throw new Error('The face-analysis frame size must be a positive number.');
    }

    const previousScan = activeScans.get(file.id);
    if (previousScan) previousScan.cancelled = true;
    const token = { cancelled: false };
    activeScans.set(file.id, token);

    let mediaSessionOpened = false;
    const startedAt = Date.now();
    const detectionArray = [];
    let totalFaceCount = 0;
    try {
      await platformRuntime.sendEvent('progressMessage', 'info', 'Initialising face detection', false, 'loadNet');
      try {
        await loadModels();
      } catch (error) {
        const modelError = new Error(
          'There has been a problem with your loadNet operation: ' +
            (error && error.message ? error.message : String(error)),
        );
        modelError.code = 'MOVIEPRINT_FACE_MODEL_LOAD_FAILED';
        try {
          await platformRuntime.sendEvent(
            'progressMessage',
            'error',
            modelError.message,
            6000,
            'loadNet',
            true,
          );
          modelError.progressToastSent = true;
        } catch (eventError) {
          modelError.progressToastSent = false;
        }
        throw modelError;
      }
      await platformRuntime.sendEvent(
        'progressMessage',
        'success',
        'Face detection successfully initialised',
        3000,
        'loadNet',
        true,
      );
      if (token.cancelled) return { cancelled: true, detectionArray: [] };

      await platformRuntime.openMediaSession(file.id, file.path);
      mediaSessionOpened = true;

      for (let index = 0; index < frameNumbers.length; index += 1) {
        if (token.cancelled) return { cancelled: true, detectionArray: [] };

        const numericFrameNumber = Number(frameNumbers[index]);
        const requestedFrameNumber = Math.min(
          file.frameCount - 1,
          Math.max(0, Math.round(Number.isFinite(numericFrameNumber) ? numericFrameNumber : 0)),
        );
        const captured = await platformRuntime.readMediaFrame(file.id, requestedFrameNumber, {
          useRatio: file.useRatio,
          frameSize,
          imageFormat: 'jpg',
          jpegQuality: 95,
          transformObject: transformObject || file.transformObject || {},
          useAspectRatio: false,
        });
        if (token.cancelled) return { cancelled: true, detectionArray: [] };

        // Like the original OpenCV worker, an undecodable frame remains
        // unrecorded so the user can retry it in a later scan.
        if (captured && captured.base64) {
          const image = await createImage(captured.base64, captured.mimeType || 'image/jpeg');
          const faces = await faceApi
            .detectAllFaces(image)
            .withFaceLandmarks()
            .withAgeAndGender()
            .withFaceDescriptors();
          if (token.cancelled) return { cancelled: true, detectionArray: [] };

          const faceCount = faces.length;
          if (faceCount === 0) {
            detectionArray.push({ frameNumber: requestedFrameNumber, faceCount });
          } else {
            const facesArray = [];
            faces.forEach(face => {
              const { age, gender, descriptor, detection } = face;
              const relativeBox = detection && detection.relativeBox;
              const score = detection && detection.score;
              if (!relativeBox || !Number.isFinite(score)) return;

              const size = Math.round(relativeBox.height * 100);
              const scoreInPercent = Math.round(score * 100);
              if (size < defaultFaceSizeThreshold || scoreInPercent < defaultFaceConfidenceThreshold) return;

              const faceDescriptor = Array.from(descriptor || []);
              if (faceDescriptor.length !== 128 || faceDescriptor.some(value => !Number.isFinite(value))) {
                throw new Error('The face-recognition model returned an invalid 128-value face descriptor.');
              }
              facesArray.push({
                score: scoreInPercent,
                size,
                box: {
                  x: roundNumber(relativeBox.x, 4),
                  y: roundNumber(relativeBox.y, 4),
                  width: roundNumber(relativeBox.width, 4),
                  height: roundNumber(relativeBox.height, 4),
                },
                gender,
                age: Math.round(age),
                faceId: createFaceId(),
                faceDescriptor,
              });
            });

            if (facesArray.length === 0) {
              detectionArray.push({ frameNumber: requestedFrameNumber, faceCount });
            } else {
              facesArray.sort((first, second) => second.size - first.size);
              totalFaceCount += facesArray.length;
              detectionArray.push({
                frameNumber: requestedFrameNumber,
                faceCount,
                largestSize: facesArray[0].size,
                facesArray,
              });
            }
          }
        }

        await onProgress(((index + 1) / Math.max(1, frameNumbers.length)) * 100);
        await yieldControl();
      }

      if (token.cancelled) return { cancelled: true, detectionArray: [] };

      await platformRuntime.insertFaceScanArray(file.id, detectionArray);
      const durationSeconds = Math.max(0.001, (Date.now() - startedAt) / 1000);
      const frameRate = Math.floor(file.frameCount / durationSeconds);
      const durationText = durationSeconds > 180
        ? Math.floor(durationSeconds / 60) + ' minutes'
        : Math.floor(durationSeconds) + ' seconds';
      const summary = 'Face scanning took ' + durationText + ' (' + frameRate +
        ' fps) ' + totalFaceCount + ' faces found in ' + detectionArray.length +
        ' of ' + frameNumbers.length + ' scanned frames';

      await platformRuntime.sendEvent(
        'finished-getting-faces',
        file.id,
        sheetId,
        detectionArray,
        faceSortMethod,
        updateSheet,
      );
      await platformRuntime.sendEvent('progress', file.id, 100);
      await platformRuntime.sendEvent('progressMessage', 'info', summary, 10000);

      return { cancelled: false, detectionArray, totalFaceCount, frameRate };
    } finally {
      if (mediaSessionOpened && file.id !== activeFileId) {
        await platformRuntime.closeMediaSession(file.id).catch(() => {});
      }
      if (activeScans.get(file.id) === token) activeScans.delete(file.id);
    }
  };

  return Object.freeze({ scan, cancel });
};
