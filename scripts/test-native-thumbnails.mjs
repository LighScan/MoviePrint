import assert from 'node:assert/strict';
import test from 'node:test';

import { captureNativeThumbFrames, recaptureNativeFrames, selectedFrameIds, loadSelectedFrames, posterSize } from '../app/utils/nativeThumbnailPipeline.js';

const makeRuntime = framesByBatch => {
  const calls = [];
  let batchIndex = 0;
  return {
    calls,
    runtime: {
      async openMediaSession(fileId, filePath) {
        calls.push({ method: 'openMediaSession', fileId, filePath });
      },
      async readMediaFrames(fileId, frameNumbers, options) {
        calls.push({ method: 'readMediaFrames', fileId, frameNumbers, options });
        return framesByBatch[batchIndex++];
      },
      async sendEvent(event, ...args) {
        calls.push({ method: 'sendEvent', event, args });
      },
    },
  };
};

const makeImageDB = () => {
  const rows = [];
  const db = {
    opened: false,
    isOpen() { return this.opened; },
    async open() { this.opened = true; },
    frameList: {
      async put(row) {
        const existingIndex = rows.findIndex(item => item.frameId === row.frameId);
        if (existingIndex >= 0) rows[existingIndex] = row;
        else rows.push(row);
      },
      async get(frameId) { return rows.find(item => item.frameId === frameId); },
      toCollection() {
        return { async primaryKeys() { return rows.map(item => item.frameId); } };
      },
    },
  };
  return { db, rows };
};

test('captures native frames in order and writes the legacy IndexedDB row shape', async () => {
  const { runtime, calls } = makeRuntime([[
    { frameNumber: 10, mimeType: 'image/jpeg', base64: 'aGVsbG8=', colorArray: [255, 0, 0] },
    { frameNumber: 21, mimeType: 'image/jpeg', base64: 'd29ybGQ=', colorArray: [0, 255, 0] },
  ], [
    { frameNumber: 35, mimeType: 'image/jpeg', base64: 'dGhpcmQ=', colorArray: [0, 0, 255] },
  ]]);
  const { db, rows } = makeImageDB();
  const urls = [];
  const events = [];

  const result = await captureNativeThumbFrames({
    file: { id: 'file-1', path: '/Movies/movie.mp4', useRatio: true },
    sheetId: 'sheet-1',
    thumbIdArray: ['thumb-1', 'thumb-2', 'thumb-3'],
    frameIdArray: ['frame-1', 'frame-2', 'frame-3'],
    frameNumberArray: [10, 20, 34],
    frameSize: 480,
    transformObject: { rotationFlag: 3 },
    platformRuntime: {
      ...runtime,
      async sendEvent(event, ...args) {
        events.push({ event, args });
      },
    },
    imageDB: db,
    batchSize: 2,
    createObjectURL: blob => {
      const url = `blob:test-${urls.length}`;
      urls.push({ url, blob });
      return url;
    },
  });

  assert.deepEqual(result, { requestedCount: 3, capturedCount: 3, emptyCount: 0 });
  assert.equal(db.opened, true);
  assert.deepEqual(rows.map(row => ({
    frameId: row.frameId,
    fileId: row.fileId,
    frameNumber: row.frameNumber,
    type: row.data.type,
    size: row.data.size,
  })), [
    { frameId: 'frame-1', fileId: 'file-1', frameNumber: 10, type: 'image/jpeg', size: 5 },
    { frameId: 'frame-2', fileId: 'file-1', frameNumber: 21, type: 'image/jpeg', size: 5 },
    { frameId: 'frame-3', fileId: 'file-1', frameNumber: 35, type: 'image/jpeg', size: 5 },
  ]);
  assert.deepEqual(events.map(item => item.event), [
    'update-objectUrl',
    'update-objectUrl',
    'update-objectUrl',
    'update-frameNumber-and-colorArray',
    'finished-getting-thumbs',
  ]);
  assert.deepEqual(events[3].args[0].map(item => item.thumbId), ['thumb-1', 'thumb-2', 'thumb-3']);
  assert.deepEqual(events[3].args[0].map(item => item.colorArray), [
    [255, 0, 0], [0, 255, 0], [0, 0, 255],
  ]);
  assert.deepEqual(events[4].args, ['file-1', 'sheet-1']);
});

test('deduplicates cached object URLs while preserving every thumb update', async () => {
  const { runtime } = makeRuntime([[
    { frameNumber: 6, base64: 'aGVsbG8=', colorArray: [1, 2, 3] },
    { frameNumber: 6, base64: 'aGVsbG8=', colorArray: [1, 2, 3] },
  ]]);
  const { db, rows } = makeImageDB();
  const events = [];
  let urlCount = 0;
  const result = await captureNativeThumbFrames({
    file: { id: 'file-2', path: '/Movies/movie.mov' },
    sheetId: 'sheet-2',
    thumbIdArray: ['thumb-a', 'thumb-b'],
    frameIdArray: ['same-frame', 'same-frame'],
    frameNumberArray: [6, 6],
    frameSize: 640,
    transformObject: {},
    platformRuntime: {
      ...runtime,
      async sendEvent(event, ...args) { events.push({ event, args }); },
    },
    imageDB: db,
    createObjectURL: () => `blob:${++urlCount}`,
  });
  assert.equal(result.capturedCount, 2);
  // IndexedDB is keyed by frameId: duplicate requests update one row and share one URL.
  assert.equal(rows.length, 1);
  assert.equal(rows[0].frameId, 'same-frame');
  assert.equal(urlCount, 1);
  assert.equal(events.filter(item => item.event === 'update-objectUrl').length, 1);
  assert.deepEqual(events.find(item => item.event === 'update-frameNumber-and-colorArray').args[0].map(x => x.thumbId), [
    'thumb-a', 'thumb-b',
  ]);
});

test('retains failed frame placeholders without creating an invalid cache record', async () => {
  const { runtime } = makeRuntime([[
    { frameNumber: 100, base64: '', colorArray: [0, 0, 0], empty: true },
  ]]);
  const { db, rows } = makeImageDB();
  const events = [];
  const result = await captureNativeThumbFrames({
    file: { id: 'file-3', path: '/Movies/movie.mp4' },
    sheetId: 'sheet-3',
    thumbIdArray: ['thumb-empty'],
    frameIdArray: ['frame-empty'],
    frameNumberArray: [100],
    frameSize: 0,
    transformObject: {},
    platformRuntime: {
      ...runtime,
      async sendEvent(event, ...args) { events.push({ event, args }); },
    },
    imageDB: db,
    createObjectURL: () => 'blob:unused',
  });
  assert.deepEqual(result, { requestedCount: 1, capturedCount: 0, emptyCount: 1 });
  assert.equal(rows.length, 0);
  assert.equal(events.find(x => x.event === 'update-frameNumber-and-colorArray').args[0][0].frameNumber, 100);
  assert.match(events.find(x => x.event === 'progressMessage').args[1], /could not decode any/);
  assert.equal(events.at(-1).event, 'finished-getting-thumbs');
});

test('keeps successfully decoded thumbnails when another frame in the same batch fails', async () => {
  const { runtime } = makeRuntime([[
    { frameNumber: 10, mimeType: 'image/jpeg', base64: 'aGVsbG8=', colorArray: [1, 2, 3] },
    { frameNumber: 20, mimeType: 'image/jpeg', base64: '', colorArray: [0, 0, 0], error: 'Frame is unavailable.' },
  ]]);
  const { db, rows } = makeImageDB();
  const events = [];
  const result = await captureNativeThumbFrames({
    file: { id: 'file-partial', path: '/Movies/partial.mp4' },
    sheetId: 'sheet-partial',
    thumbIdArray: ['thumb-good', 'thumb-bad'],
    frameIdArray: ['frame-good', 'frame-bad'],
    frameNumberArray: [10, 20],
    frameSize: 480,
    transformObject: {},
    platformRuntime: {
      ...runtime,
      async sendEvent(event, ...args) { events.push({ event, args }); },
    },
    imageDB: db,
    createObjectURL: () => 'blob:good',
  });

  assert.deepEqual(result, { requestedCount: 2, capturedCount: 1, emptyCount: 1 });
  assert.deepEqual(rows.map(row => row.frameId), ['frame-good']);
  const warning = events.find(item => item.event === 'progressMessage');
  assert.match(warning.args[1], /1 of 2 thumbnails/);
  assert.equal(events.at(-1).event, 'finished-getting-thumbs');
});

test('rejects misaligned thumbnail IDs before opening storage or a decoder', async () => {
  const { runtime, calls } = makeRuntime([]);
  const { db } = makeImageDB();
  await assert.rejects(() => captureNativeThumbFrames({
    file: { id: 'file-4', path: '/Movies/movie.mp4' },
    sheetId: 'sheet-4',
    thumbIdArray: ['thumb'],
    frameIdArray: [],
    frameNumberArray: [12],
    frameSize: 0,
    transformObject: {},
    platformRuntime: runtime,
    imageDB: db,
  }), /not aligned/);
  assert.equal(calls.length, 0);
  assert.equal(db.opened, false);
});


test('native recapture preserves existing frame IDs and requested cache indices', async () => {
  const calls = [];
  const { db, rows } = makeImageDB();
  rows.push({
    frameId: 'poster-1',
    fileId: 'file-5',
    frameNumber: 51,
    data: new Blob(['old-poster'], { type: 'image/jpeg' }),
  });
  const readBatches = [
    [
      { requestedFrameNumber: 10, frameNumber: 11, base64: 'aGVsbG8=', mimeType: 'image/jpeg' },
      { requestedFrameNumber: 20, frameNumber: 19, base64: 'd29ybGQ=', mimeType: 'image/jpeg' },
    ],
    [
      { requestedFrameNumber: 30, frameNumber: 31, base64: 'dGhpcmQ=', mimeType: 'image/jpeg' },
    ],
  ];
  let batchIndex = 0;
  const runtime = {
    async openMediaSession(fileId, filePath) {
      calls.push({ method: 'open', fileId, filePath });
    },
    async readMediaFrames(fileId, frameNumbers, options) {
      calls.push({ method: 'frames', fileId, frameNumbers, options });
      return readBatches[batchIndex++];
    },
    async readMediaFrame(fileId, frameNumber, options) {
      calls.push({ method: 'poster', fileId, frameNumber, options });
      return { frameNumber: 49, base64: 'cG9zdGVy', mimeType: 'image/jpeg' };
    },
    async closeMediaSession(fileId) {
      calls.push({ method: 'close', fileId });
    },
  };
  let urlIndex = 0;
  const result = await recaptureNativeFrames({
    files: [{
      id: 'file-5',
      name: 'Film.mp4',
      path: '/Movies/Film.mp4',
      useRatio: true,
      frameCount: 100,
      posterFrameId: 'poster-1',
      transformObject: { rotationFlag: 1 },
    }],
    sheetsByFileId: {
      'file-5': {
        'sheet-1': {
          thumbsArray: [
            { frameId: 'thumb-frame-1', frameNumber: 10 },
            { frameId: 'thumb-frame-2', frameNumber: 20 },
          ],
        },
        'sheet-2': {
          thumbsArray: [{ frameId: 'thumb-frame-3', frameNumber: 30 }],
        },
      },
    },
    frameSize: 640,
    platformRuntime: runtime,
    imageDB: db,
    activeFileId: 'file-active',
    defaultTransformObject: { rotationFlag: 3 },
    createObjectURL: () => 'blob:recaptured-' + (++urlIndex),
    batchSize: 2,
  });

  assert.equal(db.opened, true);
  assert.equal(result.requestedCount, 4);
  assert.equal(result.capturedCount, 4);
  assert.equal(result.emptyCount, 0);
  assert.equal(result.processedFileCount, 1);
  assert.deepEqual(result.failedFiles, []);
  assert.deepEqual(Object.keys(result.objectUrlsByFrameId).sort(), [
    'poster-1', 'thumb-frame-1', 'thumb-frame-2', 'thumb-frame-3',
  ]);
  assert.deepEqual(
    rows.map(row => [row.frameId, row.frameNumber]).sort((a, b) => a[0].localeCompare(b[0])),
    [
      ['poster-1', 51],
      ['thumb-frame-1', 10],
      ['thumb-frame-2', 20],
      ['thumb-frame-3', 30],
    ],
  );
  assert.equal(calls.filter(item => item.method === 'open').length, 1);
  assert.equal(calls.filter(item => item.method === 'close').length, 1);
  assert.equal(calls.find(item => item.method === 'frames').options.jpegQuality, 95);
  assert.deepEqual(calls.find(item => item.method === 'poster').options.transformObject, {
    rotationFlag: 3,
  });
});

test('recaptures the poster even when a movie has no sheets', async () => {
  const { db, rows } = makeImageDB();
  const calls = [];
  const runtime = {
    async openMediaSession(fileId, filePath) {
      calls.push({ method: 'open', fileId, filePath });
    },
    async readMediaFrames() {
      throw new Error('No thumbnail batches should be requested without sheets.');
    },
    async readMediaFrame(fileId, frameNumber, options) {
      calls.push({ method: 'poster', fileId, frameNumber, options });
      return { frameNumber, base64: 'cG9zdGVy', mimeType: 'image/jpeg' };
    },
    async closeMediaSession(fileId) {
      calls.push({ method: 'close', fileId });
    },
  };

  const result = await recaptureNativeFrames({
    files: [{
      id: 'file-without-sheets',
      name: 'Film.mov',
      path: '/Movies/Film.mov',
      frameCount: 20,
      posterFrameId: 'poster-only',
    }],
    sheetsByFileId: { 'file-without-sheets': {} },
    frameSize: 0,
    platformRuntime: runtime,
    imageDB: db,
    activeFileId: undefined,
    createObjectURL: () => 'blob:poster-only',
  });

  assert.equal(result.requestedCount, 1);
  assert.equal(result.capturedCount, 1);
  assert.equal(result.processedFileCount, 1);
  assert.deepEqual(result.failedFiles, []);
  assert.deepEqual(rows.map(row => [row.frameId, row.frameNumber]), [['poster-only', 11]]);
  assert.deepEqual(calls.map(call => call.method), ['open', 'poster', 'close']);
});


test('only-missing recapture preserves existing WebKit cache rows and rebuilds missing frames', async () => {
  const { db, rows } = makeImageDB();
  const cachedBlob = new Blob(['already-cached'], { type: 'image/jpeg' });
  rows.push(
    { frameId: 'cached-thumb', fileId: 'file-restore', frameNumber: 10, data: cachedBlob },
    { frameId: 'cached-poster', fileId: 'file-restore', frameNumber: 51, data: cachedBlob },
  );

  const calls = [];
  const runtime = {
    async openMediaSession(fileId, filePath) {
      calls.push({ method: 'open', fileId, filePath });
    },
    async readMediaFrames(fileId, frameNumbers, options) {
      calls.push({ method: 'frames', fileId, frameNumbers, options });
      return [{ frameNumber: 20, base64: 'bWlzc2luZw==', mimeType: 'image/jpeg' }];
    },
    async readMediaFrame() {
      throw new Error('The existing poster is already cached and must not be recaptured.');
    },
    async closeMediaSession(fileId) {
      calls.push({ method: 'close', fileId });
    },
  };

  const result = await recaptureNativeFrames({
    files: [{
      id: 'file-restore',
      name: 'Film.mp4',
      path: '/Movies/Film.mp4',
      frameCount: 100,
      posterFrameId: 'cached-poster',
    }],
    sheetsByFileId: {
      'file-restore': {
        'sheet-1': {
          thumbsArray: [
            { frameId: 'cached-thumb', frameNumber: 10 },
            { frameId: 'missing-thumb', frameNumber: 20 },
          ],
        },
      },
    },
    frameSize: 640,
    platformRuntime: runtime,
    imageDB: db,
    onlyMissing: true,
    activeFileId: undefined,
    createObjectURL: () => 'blob:restored-thumb',
  });

  assert.equal(result.requestedCount, 1);
  assert.equal(result.capturedCount, 1);
  assert.equal(result.emptyCount, 0);
  assert.deepEqual(result.failedFiles, []);
  assert.deepEqual(Object.keys(result.objectUrlsByFrameId), ['missing-thumb']);
  assert.deepEqual(calls.filter(item => item.method === 'frames').map(item => item.frameNumbers), [[20]]);
  assert.equal(calls.some(item => item.method === 'poster'), false);
  assert.equal(rows.find(item => item.frameId === 'cached-thumb').data, cachedBlob);
  assert.equal(rows.find(item => item.frameId === 'cached-poster').data, cachedBlob);
  assert.deepEqual(
    rows.map(item => [item.frameId, item.frameNumber]).sort((a, b) => a[0].localeCompare(b[0])),
    [
      ['cached-poster', 51],
      ['cached-thumb', 10],
      ['missing-thumb', 20],
    ],
  );
});

test('only-missing recapture avoids opening a movie when all its thumbnails are cached', async () => {
  const { db, rows } = makeImageDB();
  const cachedBlob = new Blob(['cached'], { type: 'image/jpeg' });
  rows.push(
    { frameId: 'thumb-1', fileId: 'file-complete', frameNumber: 10, data: cachedBlob },
    { frameId: 'poster-1', fileId: 'file-complete', frameNumber: 51, data: cachedBlob },
  );
  const calls = [];
  const runtime = {
    async openMediaSession(...args) { calls.push(['open', ...args]); },
    async readMediaFrames(...args) { calls.push(['frames', ...args]); return []; },
    async readMediaFrame(...args) { calls.push(['poster', ...args]); return {}; },
    async closeMediaSession(...args) { calls.push(['close', ...args]); },
  };

  const result = await recaptureNativeFrames({
    files: [{
      id: 'file-complete',
      path: '/Movies/Complete.mp4',
      frameCount: 100,
      posterFrameId: 'poster-1',
    }],
    sheetsByFileId: {
      'file-complete': {
        'sheet-1': { thumbsArray: [{ frameId: 'thumb-1', frameNumber: 10 }] },
      },
    },
    frameSize: 640,
    platformRuntime: runtime,
    imageDB: db,
    onlyMissing: true,
  });

  assert.equal(result.requestedCount, 0);
  assert.equal(result.capturedCount, 0);
  assert.equal(result.processedFileCount, 1);
  assert.deepEqual(result.failedFiles, []);
  assert.deepEqual(calls, []);
  assert.equal(rows.length, 2);
});

test('binary thumbnails become visible before the following batch is requested', async () => {
  const { db, rows } = makeImageDB();
  const events = [];
  const batchSizes = [];
  db.frameList.bulkPut = async batch => {
    batchSizes.push(batch.length);
    rows.push(...batch);
  };
  const blob = new Blob(['image bytes'], { type: 'image/jpeg' });
  await captureNativeThumbFrames({
    file: { id: 'm', path: '/test.mov' }, sheetId: 's',
    thumbIdArray: ['a', 'b'], frameIdArray: ['1', '2'], frameNumberArray: [0, 7],
    frameSize: 640, batchSize: 1, imageDB: db, createObjectURL: () => 'blob:frame',
    platformRuntime: {
      async openMediaSession() { return true; },
      async readMediaFrames(id, numbers, options) {
        assert.equal(options.delivery, 'resource');
        if (numbers[0] === 7) assert.deepEqual(events, ['update-objectUrl']);
        return [{ blob, frameNumber: numbers[0] }];
      },
      async sendEvent(event) { events.push(event); },
    },
  });
  assert.deepEqual(batchSizes, [1, 1]);
  assert.equal(rows[0].data, blob);
  assert.equal(rows[1].frameNumber, 7);
});

test('startup loads the active sheet first, skips unrelated rows and cancels stale pages', async () => {
  const ids = selectedFrameIds({
    file: { posterFrameId: 'active-poster' },
    thumbs: [{ frameId: 'visible' }],
    allThumbs: [{ frameId: 'hidden' }, { frameId: 'visible' }],
    files: [{ posterFrameId: 'other-poster' }, { posterFrameId: 'active-poster' }],
  });
  assert.deepEqual(ids, ['active-poster', 'visible', 'hidden', 'other-poster']);
  const loaded = [];
  const table = {
    async bulkGet(keys) {
      return keys.map(frameId => frameId === 'hidden' ? undefined : { frameId, data: 'bytes' });
    },
  };
  const missing = await loadSelectedFrames(table, ids, rows => loaded.push(...rows), () => true);
  assert.deepEqual([...missing], ['hidden']);
  assert.deepEqual(loaded.map(row => row.frameId), ['active-poster', 'visible', 'other-poster']);
  let active = true;
  const pages = [];
  await loadSelectedFrames(table, Array.from({ length: 180 }, (_, i) => i), rows => {
    pages.push(rows.length);
    active = false;
  }, () => active);
  assert.deepEqual(pages, [75]);
});

test('poster sizing covers transform editor while bounding original-resolution requests', () => {
  assert.deepEqual([0, 120, 640, 4096].map(posterSize), [960, 480, 640, 960]);
});

test('one frame player steps request only the new edge and reuse decoded images', async () => {
  const { default: createCache } = await import(new URL('../app/utils/playerFrameCache.js', import.meta.url));
  const calls = [];
  let decoded = 0;
  const cache = createCache({
    async readMediaFrames(fileId, numbers, options) {
      assert.equal(options.delivery, 'resource');
      assert.equal(options.preview, true);
      assert.ok(numbers.length <= 6);
      calls.push(numbers);
      return numbers.map(requestedFrameNumber => ({ requestedFrameNumber, blob: new Blob(['jpeg']) }));
    },
  }, async () => {
    decoded += 1;
    return { naturalWidth: 640, naturalHeight: 360 };
  });
  const file = { id: 'm', frameCount: 100 };
  const strip = start => Array.from({ length: 20 }, (_, i) => start + i);
  const first = await cache.read(file, strip(0), 10, { frameSize: 640 });
  assert.equal(first.length, 20);
  assert.equal(calls[0][0], 10);
  assert.equal(calls.flat().length, 20);
  await cache.read(file, strip(1), 11, { frameSize: 640 });
  assert.deepEqual(calls.at(-1), [20]);
  assert.equal(decoded, 21);
  cache.setBudget(4, true);
  await cache.read(file, strip(1), 11, { frameSize: 640 });
  assert.equal(calls.flat().length, 41);
  await cache.read(file, strip(1), 11, { frameSize: 320 });
  assert.equal(calls.flat().length, 61);
  cache.clear();
});

test('rapid jumps drop superseded batches and never reuse frames from a replacement file', async () => {
  const { default: createCache } = await import(new URL('../app/utils/playerFrameCache.js', import.meta.url));
  const calls = [];
  let resume;
  const gate = new Promise(resolve => { resume = resolve; });
  const cache = createCache({
    async readMediaFrames(id, numbers) {
      calls.push(numbers);
      if (calls.length === 1) await gate;
      return numbers.map(requestedFrameNumber => ({ requestedFrameNumber, base64: 'Zg==' }));
    },
  }, async () => ({ naturalWidth: 20, naturalHeight: 10 }));
  const file = { id: 'm', path: 'a', frameCount: 100 };
  const first = cache.read(file, [1, 2, 3, 4, 5, 6, 7], 4, {});
  const second = cache.read(file, [45], 45, {});
  const latest = cache.read(file, [74], 74, {});
  resume();
  assert.deepEqual(await first, []);
  assert.deepEqual(await second, []);
  assert.equal((await latest)[0].requestedFrameNumber, 74);
  assert.equal(calls.length, 2);
  await cache.read({ ...file, path: 'b' }, [74], 74, {});
  assert.equal(calls.length, 3);
  cache.clear();
});
