import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveRuntimePaths } from '../app/utils/runtimePaths.js';

test('native paths are returned as an immutable result', () => {
  const resolved = resolveRuntimePaths({
    nativePaths: {
      desktop: '/Users/test/Desktop',
      userData: '/Users/test/Library/Application Support/MoviePrint',
    },
  });
  assert.deepEqual(resolved, {
    desktop: '/Users/test/Desktop',
    userData: '/Users/test/Library/Application Support/MoviePrint',
    source: 'native',
  });
  assert.equal(Object.isFrozen(resolved), true);
});

test('missing or incomplete native paths are rejected', () => {
  assert.throws(() => resolveRuntimePaths({}), /could not resolve/);
  assert.throws(
    () => resolveRuntimePaths({ nativePaths: { desktop: '/Users/test/Desktop' } }),
    /could not resolve/,
  );
});
