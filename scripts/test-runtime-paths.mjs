import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveRuntimePaths } from '../app/utils/runtimePaths.js';

test('native paths are preferred and returned without consulting Electron', () => {
  const resolved = resolveRuntimePaths({
    nativePaths: {
      desktop: '/Users/test/Desktop',
      userData: '/Users/test/Library/Application Support/MoviePrint_v004',
    },
    getPath: () => {
      throw new Error('Electron path lookup must not be used by the native host');
    },
  });
  assert.deepEqual(resolved, {
    desktop: '/Users/test/Desktop',
    userData: '/Users/test/Library/Application Support/MoviePrint_v004',
    source: 'native',
  });
  assert.equal(Object.isFrozen(resolved), true);
});

test('Electron path lookup remains the fallback for the original app', () => {
  const calls = [];
  const resolved = resolveRuntimePaths({
    getPath: name => {
      calls.push(name);
      return name === 'desktop' ? '/Users/test/Desktop' : '/Users/test/Library/Application Support/MoviePrint_v004';
    },
  });
  assert.deepEqual(calls, ['desktop', 'userData']);
  assert.deepEqual(resolved, {
    desktop: '/Users/test/Desktop',
    userData: '/Users/test/Library/Application Support/MoviePrint_v004',
    source: 'electron',
  });
});

test('invalid path data is rejected instead of silently constructing a bad database path', () => {
  assert.throws(() => resolveRuntimePaths({ nativePaths: { desktop: '/Users/test/Desktop' } }), /could not resolve/);
});
