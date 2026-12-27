import assert from 'node:assert/strict';
import test from 'node:test';

import { captureNativeThumbFrames } from '../app/utils/nativeThumbnailPipeline.js';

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
      async put(row) { rows.push(row); },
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
  assert.equal(rows.length, 2);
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
