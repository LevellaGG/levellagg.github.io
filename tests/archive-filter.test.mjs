import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chrono } from '../src/app/archive/filters/archive-filter.ts';

const game = (title, month, createdAt) => ({ title, month, createdAt });
const order = games => [...games].sort(chrono).map(g => g.title);

test('chrono: by month, games without a month last', () => {
  assert.deepEqual(order([game('B', null, '1'), game('C', 12, '1'), game('A', 3, '1')]), ['A', 'C', 'B']);
});

test('chrono: within a month, in the order the games were added', () => {
  const tlou = game('The Last of Us Part I', 12, '2026-12-04T21:47:23.139Z');
  const ruina = game('Library of Ruina', 12, '2026-12-14T01:30:00.000Z');
  assert.deepEqual(order([ruina, tlou]), ['The Last of Us Part I', 'Library of Ruina']);
});

test('chrono: games added at the same moment go by title', () => {
  assert.deepEqual(order([game('Б', 11, 'x'), game('А', 11, 'x')]), ['А', 'Б']);
});
