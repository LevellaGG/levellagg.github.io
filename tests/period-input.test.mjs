import test from 'node:test';
import assert from 'node:assert/strict';
import { hasEnd, parsePeriod, periodFromGame, yearOptions } from '../src/app/archive/admin/period-input.ts';

const input = (year, month, endYear = '', endMonth = '') => ({ year, month, endYear, endMonth });

test('only completed and dropped games have an end', () => {
  assert.deepEqual(['completed', 'dropped', 'in_progress', 'planned'].map(hasEnd), [true, true, false, false]);
});

test('the form starts from the game, unknown months as empty', () => {
  assert.deepEqual(periodFromGame({ year: 2025, month: null, endYear: 2026, endMonth: 2 }),
    { year: '2025', month: '', endYear: '2026', endMonth: '2' });
});

test('years: up to next year, newest first, keeping a year the game already has', () => {
  const ys = yearOptions(2026, { year: 2010, endYear: null });
  assert.equal(ys[0], 2027);
  assert.ok(ys.includes(2015) && ys.includes(2010));
  assert.deepEqual(ys.slice(-2), [2015, 2010]);
});

test('a finished game: start and end, the end not before the start', () => {
  assert.deepEqual(parsePeriod(input('2025', '11', '2026', '2'), 'completed'), { year: 2025, month: 11, endYear: 2026, endMonth: 2 });
  assert.deepEqual(parsePeriod(input('2025', '', '2025', ''), 'dropped'), { year: 2025, month: null, endYear: 2025, endMonth: null });
  assert.equal(parsePeriod(input('2025', '5', '2025', '4'), 'completed'), 'period');
  assert.equal(parsePeriod(input('2025', '5', '2024', ''), 'completed'), 'period');
  assert.equal(parsePeriod(input('2025', '5', '', ''), 'completed'), 'period');
  assert.equal(parsePeriod(input('', '5', '2025', '6'), 'completed'), 'period');
});

test('a game in progress or planned keeps no end, whatever the form held', () => {
  assert.deepEqual(parsePeriod(input('2025', '3', '2026', '1'), 'in_progress'), { year: 2025, month: 3, endYear: null, endMonth: null });
});
