import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import arrayMove from '../app/utils/arrayMove.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('arrayMove reorders immutably in both directions', () => {
  const original = ['a', 'b', 'c', 'd'];
  assert.deepEqual(arrayMove(original, 1, 3), ['a', 'c', 'd', 'b']);
  assert.deepEqual(arrayMove(original, 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(original, ['a', 'b', 'c', 'd']);
});

test('arrayMove safely ignores invalid and unchanged indexes', () => {
  const original = ['a', 'b'];
  assert.deepEqual(arrayMove(original, 0, 0), original);
  assert.deepEqual(arrayMove(original, -1, 1), original);
  assert.deepEqual(arrayMove(original, 0, 5), original);
  assert.throws(() => arrayMove(null, 0, 1), TypeError);
});

test('sortable grids use dnd-kit rather than react-sortable-hoc', () => {
  for (const path of ['app/components/SceneGrid.js', 'app/components/ThumbGrid.js']) {
    const source = read(path);
    assert.ok(source.includes("from '@dnd-kit/react'"), path);
    assert.ok(source.includes("from '@dnd-kit/react/sortable'"), path);
    assert.ok(source.includes('useSortable'), path);
    assert.ok(!source.includes('react-sortable-hoc'), path);
  }
});
