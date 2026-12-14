import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detailsFromGame, parseDetails } from '../src/app/archive/admin/details-input.ts';

const EMPTY = { tags: '', rating: '', deaths: '', reloads: '', notes: '' };

test('detailsFromGame fills the form from a game', () => {
  assert.deepEqual(
    detailsFromGame({ tags: ['RPG', 'Souls'], rating: 7.5, deaths: 0, reloads: null, notes: 'Good' }),
    { tags: 'RPG, Souls', rating: '7.5', deaths: '0', reloads: '', notes: 'Good' },
  );
  assert.deepEqual(detailsFromGame({ tags: [] }), EMPTY);
});

test('parseDetails turns empty fields into nothing', () => {
  assert.deepEqual(parseDetails(EMPTY), { tags: [], rating: null, deaths: null, reloads: null, notes: '' });
});

test('parseDetails splits tags on commas', () => {
  assert.deepEqual(parseDetails({ ...EMPTY, tags: ' RPG ,, Souls,' }).tags, ['RPG', 'Souls']);
});

test('parseDetails reads ratings in steps of 0.5, with a dot or a comma', () => {
  assert.equal(parseDetails({ ...EMPTY, rating: '7.5' }).rating, 7.5);
  assert.equal(parseDetails({ ...EMPTY, rating: '7,5' }).rating, 7.5);
  assert.equal(parseDetails({ ...EMPTY, rating: ' 10 ' }).rating, 10);
  assert.equal(parseDetails({ ...EMPTY, rating: '1' }).rating, 1);
  for (const bad of ['7.3', '0.5', '0', '10.5', 'abc', '-1']) assert.equal(parseDetails({ ...EMPTY, rating: bad }), 'rating', bad);
});

test('parseDetails reads deaths and reloads as whole numbers from 0', () => {
  const d = parseDetails({ ...EMPTY, deaths: '0', reloads: '42' });
  assert.equal(d.deaths, 0);
  assert.equal(d.reloads, 42);
  for (const bad of ['-1', '1.5', 'x']) {
    assert.equal(parseDetails({ ...EMPTY, deaths: bad }), 'deaths', bad);
    assert.equal(parseDetails({ ...EMPTY, reloads: bad }), 'reloads', bad);
  }
});

test('parseDetails trims the review', () => {
  assert.equal(parseDetails({ ...EMPTY, notes: '  Great game \n' }).notes, 'Great game');
});
