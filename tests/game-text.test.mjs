import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkSource, normalizeTitle, periodText } from '../src/app/archive/game/game-text.ts';

test('normalizeTitle lowercases, ё→е, trims, collapses whitespace', () => {
  assert.equal(normalizeTitle('  Ёлка   ПАРТИ\t2 '), 'елка парти 2');
});
test('normalizeTitle handles null', () => assert.equal(normalizeTitle(null), ''));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

test('periodText uses the given months and now word', () => {
  assert.equal(periodText({ year: 2026, month: 11, endYear: 2026, endMonth: 12, status: 'completed' }, MONTHS, 'now'), 'Nov – Dec 2026');
  assert.equal(periodText({ year: 2026, month: 11, endYear: 2027, endMonth: 1, status: 'completed' }, MONTHS, 'now'), 'Nov 2026 – Jan 2027');
  assert.equal(periodText({ year: 2026, month: 11, status: 'in_progress' }, MONTHS, 'now'), 'Nov 2026 – now');
});

test('linkSource returns a translation key', () => {
  assert.deepEqual(linkSource('https://vkvideo.ru/x'), { cls: 'vkv', key: 'links.vkVideo' });
  assert.deepEqual(linkSource('https://youtu.be/x'), { cls: 'yt', key: 'links.youtube' });
  assert.deepEqual(linkSource('https://example.com'), { cls: '', key: 'links.generic' });
});
