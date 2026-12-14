import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeSnapshot } from '../scripts/archive-snapshot.ts';

const game = (id, title) => ({ id, title, year: 2026, status: 'completed', tags: [], links: [] });
const COMMITTED = { settings: { theme: 'pink', updatedAt: 'x' }, games: [game('a', 'Committed')] };
const LIVE = { settings: { theme: 'green' }, games: [game('b', 'Live')] };
const DB = [game('c', 'From the database')];

test('the database games win; settings stay the committed ones', () => {
  const r = mergeSnapshot(COMMITTED, DB, LIVE);
  assert.equal(r.source, 'database');
  assert.deepEqual(r.data, { settings: COMMITTED.settings, games: DB });
});

test('without the database, the live site games are kept', () => {
  const r = mergeSnapshot(COMMITTED, null, LIVE);
  assert.equal(r.source, 'live site');
  assert.deepEqual(r.data, { settings: COMMITTED.settings, games: LIVE.games });
});

test('an empty database answer never wipes the snapshot', () => {
  assert.equal(mergeSnapshot(COMMITTED, [], LIVE).source, 'live site');
  assert.equal(mergeSnapshot(COMMITTED, [], null).source, 'committed');
});

test('with nothing else, the committed data.json stays as it is', () => {
  const r = mergeSnapshot(COMMITTED, null, null);
  assert.equal(r.source, 'committed');
  assert.deepEqual(r.data, COMMITTED);
});

test('a live data.json without games is ignored', () => {
  assert.equal(mergeSnapshot(COMMITTED, null, { settings: {} }).source, 'committed');
  assert.equal(mergeSnapshot(COMMITTED, null, { settings: {}, games: [] }).source, 'committed');
});
