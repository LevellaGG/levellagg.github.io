import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTitle } from '../src/app/core/text.ts';

test('normalizeTitle lowercases, ё→е, trims, collapses whitespace', () => {
  assert.equal(normalizeTitle('  Ёлка   ПАРТИ\t2 '), 'елка парти 2');
});
test('normalizeTitle handles null', () => assert.equal(normalizeTitle(null), ''));
