import { test } from 'node:test';
import assert from 'node:assert/strict';
import { archiveCover, findInArchive } from '../src/app/archive/admin/add-game-rules.ts';

test('archiveCover takes the large IGDB cover', () => {
  assert.equal(
    archiveCover('https://images.igdb.com/igdb/image/upload/t_cover_big/co1abc.jpg'),
    'https://images.igdb.com/igdb/image/upload/t_720p/co1abc.jpg',
  );
  assert.equal(archiveCover(null), null);
  assert.equal(archiveCover(''), null);
});

const GAMES = [
  { id: 'a', title: 'Atomic Heart', altTitles: 'Атомик Харт', igdbId: null },
  { id: 'b', title: 'Hollow Knight', altTitles: '', igdbId: 14593 },
];

test('findInArchive matches by IGDB id', () => {
  assert.equal(findInArchive({ igdb_id: 14593, name: 'Something else' }, GAMES)?.id, 'b');
});

test('findInArchive matches by title and alternative titles', () => {
  assert.equal(findInArchive({ igdb_id: 1, name: 'atomic  HEART' }, GAMES)?.id, 'a');
  assert.equal(findInArchive({ igdb_id: 1, name: 'Атомик Харт' }, GAMES)?.id, 'a');
  assert.equal(findInArchive({ igdb_id: 1, name: 'Hades' }, GAMES), undefined);
});
