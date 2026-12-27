import test from 'node:test';
import assert from 'node:assert/strict';
import { bytesToBase64 } from '../app/utils/bytesToBase64.js';

test('binary encoder handles a small image buffer', () => {
  assert.equal(bytesToBase64(new Uint8Array([0x4d, 0x6f, 0x76, 0x69, 0x65])), 'TW92aWU=');
});

test('binary encoder handles large image buffers without stack expansion', () => {
  const bytes = new Uint8Array(2 * 1024 * 1024);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = i % 251;
  const encoded = bytesToBase64(bytes);
  assert.equal(encoded.length, Math.ceil(bytes.length / 3) * 4);
  assert.equal(encoded.slice(0, 16), 'AAECAwQFBgcICQoL');
  assert.equal(encoded.slice(-8), '8OHy8/T1');
});

test('binary encoder accepts ArrayBuffer views with offsets', () => {
  const source = new Uint8Array([99, 1, 2, 3, 99]);
  assert.equal(bytesToBase64(source.subarray(1, 4)), 'AQID');
});

test('binary encoder rejects absent bytes', () => {
  assert.throws(() => bytesToBase64(null), /Binary image data is required/);
});
