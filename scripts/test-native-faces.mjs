import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createNativeFaceScanner,
  resolveNativeFaceOccurrences,
} from '../app/utils/nativeFaceDetection.js';

const makeFaceApi = detections => {
  const loadedUris = [];
  const network = { async loadFromUri(uri) { loadedUris.push(uri); } };
  return {
    loadedUris,
    api: {
      nets: {
        ssdMobilenetv1: network,
        faceLandmark68Net: network,
        ageGenderNet: network,
        faceRecognitionNet: network,
      },
      detectAllFaces(image) {
        return {
          withFaceLandmarks() {
            return {
              withAgeAndGender() {
                return {
                  async withFaceDescriptors() {
                    return typeof detections === 'function' ? detections(image) : detections;
                  },
                };
              },
            };
          },
        };
      },
    },
  };
};

const makeFace = ({
  size = 0.2, score = 0.95, age = 34.6, gender = 'female',
  descriptor = new Float32Array(128).fill(0.125), x = 0.1,
} = {}) => ({
  age, gender, descriptor,
  detection: { score, relativeBox: { x, y: 0.2, width: 0.15, height: size } },
});

const makeRuntime = () => {
  const calls = [];
  return {
    calls,
    async openMediaSession(fileId, filePath) { calls.push(['open', fileId, filePath]); },
    async readMediaFrame(fileId, frameNumber, options) {
      calls.push(['frame', fileId, frameNumber, options]);
      return { base64: 'ZmFrZS1mcmFtZQ==', mimeType: 'image/jpeg' };
    },
    async insertFaceScanArray(fileId, records) { calls.push(['insert', fileId, records]); },
    async sendEvent(event, ...args) { calls.push(['event', event, ...args]); },
    async closeMediaSession(fileId) { calls.push(['close', fileId]); },
  };
};

const movie = {
  id: 'movie-1', path: '/Movies/Movie.mov', frameCount: 100,
  useRatio: true, transformObject: { rotationFlag: 3, cropTop: 1 },
};

test('loads the original four local face-api networks and preserves the legacy record shape', async () => {
  const { api, loadedUris } = makeFaceApi([
    makeFace({ size: 0.31, score: 0.99, age: 40.2, gender: 'male', x: 0.2 }),
    makeFace({ size: 0.21, score: 0.88, age: 20.7, gender: 'female', x: 0.4 }),
    makeFace({ size: 0.08, score: 0.99 }),
    makeFace({ size: 0.3, score: 0.4 }),
  ]);
  const runtime = makeRuntime();
  const images = [], progress = [];
  let id = 0;
  const scanner = createNativeFaceScanner({
    faceApi: api, createFaceId: () => 'face-' + (++id),
    createImage: async (base64, mimeType) => { images.push([base64, mimeType]); return { image: true }; },
    getWeightsUri: () => 'file:///MoviePrintUI/dist/weights/',
    yieldControl: async () => {},
  });
  const result = await scanner.scan({
    file: movie, frameNumbers: [4], platformRuntime: runtime, activeFileId: movie.id,
    sheetId: 'faces-sheet', faceSortMethod: 'face-size', updateSheet: false,
    transformObject: { rotationFlag: 1 }, frameSize: 540, defaultFaceConfidenceThreshold: 70,
    defaultFaceSizeThreshold: 10, onProgress: value => progress.push(value),
  });

  assert.equal(result.cancelled, false);
  assert.equal(result.totalFaceCount, 2);
  assert.deepEqual(loadedUris, Array(4).fill('file:///MoviePrintUI/dist/weights/'));
  const insert = runtime.calls.find(call => call[0] === 'insert');
  assert.equal(insert[1], movie.id);
  const [record] = insert[2];
  assert.equal(record.frameNumber, 4);
  assert.equal(record.faceCount, 4);
  assert.equal(record.largestSize, 31);
  assert.deepEqual(record.facesArray.map(face => face.size), [31, 21]);
  assert.equal(record.facesArray[0].faceId, 'face-1');
  assert.equal(record.facesArray[0].score, 99);
  assert.equal(record.facesArray[0].age, 40);
  assert.equal(record.facesArray[0].gender, 'male');
  assert.deepEqual(record.facesArray[0].box, { x: 0.2, y: 0.2, width: 0.15, height: 0.31 });
  assert.equal(record.facesArray[0].faceDescriptor.length, 128);
  assert(record.facesArray[0].faceDescriptor.every(value => value === 0.125));
  const frameCall = runtime.calls.find(call => call[0] === 'frame');
  assert.equal(frameCall[2], 4);
  assert.deepEqual(frameCall[3], {
    useRatio: true, frameSize: 540, imageFormat: 'jpg', jpegQuality: 95,
    transformObject: { rotationFlag: 1 }, useAspectRatio: false,
  });
  assert.deepEqual(images, [['ZmFrZS1mcmFtZQ==', 'image/jpeg']]);
  assert.deepEqual(progress, [100]);
  const finish = runtime.calls.find(call => call[0] === 'event' && call[1] === 'finished-getting-faces');
  assert.deepEqual(finish.slice(1), [
    'finished-getting-faces', movie.id, 'faces-sheet', insert[2], 'face-size', false,
  ]);
});

test('persists no-face records and skips frames the native decoder cannot provide', async () => {
  const { api } = makeFaceApi([]);
  const runtime = makeRuntime();
  runtime.readMediaFrame = async (fileId, frameNumber, options) => {
    runtime.calls.push(['frame', fileId, frameNumber, options]);
    return frameNumber === 6 ? { base64: '', mimeType: 'image/jpeg' } : { base64: 'ZmFrZQ==' };
  };
  const scanner = createNativeFaceScanner({
    faceApi: api, createFaceId: () => 'face', createImage: async () => ({}),
    getWeightsUri: () => 'file:///weights/', yieldControl: async () => {},
  });
  await scanner.scan({ file: movie, frameNumbers: [5, 6], platformRuntime: runtime, activeFileId: movie.id });
  const insert = runtime.calls.find(call => call[0] === 'insert');
  assert.deepEqual(insert[2], [{ frameNumber: 5, faceCount: 0 }]);
});

test('cancellation stops before persistence or completion events and closes inactive media sessions', async () => {
  const { api } = makeFaceApi([makeFace()]);
  const runtime = makeRuntime();
  let scanner;
  scanner = createNativeFaceScanner({
    faceApi: api, createFaceId: () => 'face', createImage: async () => ({}),
    getWeightsUri: () => 'file:///weights/', yieldControl: async () => scanner.cancel(movie.id),
  });
  const result = await scanner.scan({
    file: movie, frameNumbers: [1, 2], platformRuntime: runtime, activeFileId: 'another-movie',
  });
  assert.equal(result.cancelled, true);
  assert.equal(runtime.calls.some(call => call[0] === 'insert'), false);
  assert.equal(runtime.calls.some(call => call[0] === 'event' && call[1] === 'finished-getting-faces'), false);
  assert(runtime.calls.some(call => call[0] === 'close' && call[1] === movie.id));
});

test('keeps the active movie decoder open and loads models only once across scans', async () => {
  const { api, loadedUris } = makeFaceApi([]);
  const runtime = makeRuntime();
  const scanner = createNativeFaceScanner({
    faceApi: api, createFaceId: () => 'face', createImage: async () => ({}),
    getWeightsUri: () => 'file:///weights/', yieldControl: async () => {},
  });
  await scanner.scan({ file: movie, frameNumbers: [2], platformRuntime: runtime, activeFileId: movie.id });
  await scanner.scan({ file: movie, frameNumbers: [3], platformRuntime: runtime, activeFileId: movie.id });
  assert.equal(loadedUris.length, 4);
  assert.equal(runtime.calls.filter(call => call[0] === 'close').length, 0);
});

test('rejects invalid descriptor vectors instead of persisting incompatible face data', async () => {
  const { api } = makeFaceApi([makeFace({ descriptor: new Float32Array(32) })]);
  const runtime = makeRuntime();
  const scanner = createNativeFaceScanner({
    faceApi: api, createFaceId: () => 'face', createImage: async () => ({}),
    getWeightsUri: () => 'file:///weights/', yieldControl: async () => {},
  });
  await assert.rejects(() => scanner.scan({
    file: movie, frameNumbers: [4], platformRuntime: runtime, activeFileId: movie.id,
  }), /invalid 128-value face descriptor/);
  assert.equal(runtime.calls.some(call => call[0] === 'insert'), false);
});

test('normalizes the legacy empty-array result when a frame has no saved face data', () => {
  const records = [];
  const matcher = (...args) => {
    assert.deepEqual(args, [records, 12, 0.6]);
    return [];
  };
  assert.equal(resolveNativeFaceOccurrences(records, 12, 0.6, matcher), null);
});

test('preserves valid face occurrence matches and rejects empty occurrence lists', () => {
  const records = [{ frameNumber: 12, faceCount: 1 }];
  const match = {
    faceIdOfOrigin: 'face-origin',
    foundFrames: [{ frameNumber: 12, facesArray: [{ faceId: 'face-origin' }] }],
  };
  assert.equal(resolveNativeFaceOccurrences(records, 12, 0.6, () => match), match);
  assert.equal(resolveNativeFaceOccurrences(records, 12, 0.6, () => ({
    faceIdOfOrigin: 'face-origin',
    foundFrames: [],
  })), null);
});

test('reports model-load failures against the initialisation toast and does not open the movie', async () => {
  const { api } = makeFaceApi([]);
  api.nets.faceRecognitionNet.loadFromUri = async () => {
    throw new Error('model request was blocked');
  };
  const runtime = makeRuntime();
  const scanner = createNativeFaceScanner({
    faceApi: api,
    createFaceId: () => 'face',
    createImage: async () => ({}),
    getWeightsUri: () => 'movieprint://app/dist/weights/',
    yieldControl: async () => {},
  });

  await assert.rejects(() => scanner.scan({
    file: movie,
    frameNumbers: [4],
    platformRuntime: runtime,
    activeFileId: movie.id,
  }), error => error.code === 'MOVIEPRINT_FACE_MODEL_LOAD_FAILED' && error.progressToastSent);

  const progressEvents = runtime.calls.filter(call => call[0] === 'event' && call[1] === 'progressMessage');
  assert(progressEvents.some(call =>
    call[2] === 'error' &&
    call[3].includes('model request was blocked') &&
    call[5] === 'loadNet' &&
    call[6] === true
  ));
  assert.equal(runtime.calls.some(call => call[0] === 'open'), false);
});

test('omits threshold-filtered face rows without a facesArray before matching', () => {
  const selectedFrame = {
    frameNumber: 12,
    faceCount: 1,
    facesArray: [{ faceId: 'origin' }],
  };
  const noQualifiedFaces = {
    frameNumber: 15,
    faceCount: 2,
  };
  const noFaces = {
    frameNumber: 18,
    faceCount: 0,
  };
  let matcherInput;
  const match = {
    faceIdOfOrigin: 'origin',
    foundFrames: [{ frameNumber: 12, facesArray: [{ faceId: 'origin' }] }],
  };

  const result = resolveNativeFaceOccurrences(
    [selectedFrame, noQualifiedFaces, noFaces],
    12,
    0.6,
    records => {
      matcherInput = records;
      return match;
    },
  );

  assert.equal(result, match);
  assert.deepEqual(matcherInput, [selectedFrame, noFaces]);
});

test('uses the saved movie transform only when no active-sheet transform is supplied', async () => {
  const { api } = makeFaceApi([]);
  const runtime = makeRuntime();
  const scanner = createNativeFaceScanner({
    faceApi: api,
    createFaceId: () => 'face',
    createImage: async () => ({}),
    getWeightsUri: () => 'file:///weights/',
    yieldControl: async () => {},
  });

  await scanner.scan({
    file: movie,
    frameNumbers: [2],
    platformRuntime: runtime,
    activeFileId: movie.id,
  });

  const frameCall = runtime.calls.find(call => call[0] === 'frame');
  assert.deepEqual(frameCall[3].transformObject, movie.transformObject);
});
