import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rowToGame } from '../src/app/archive/archive-rows.ts';

const FULL = {
  id: 'a1',
  title: 'Hollow Knight',
  alt_titles: 'HK',
  year: 2026,
  month: 11,
  end_year: 2026,
  end_month: 12,
  status: 'completed',
  tags: ['Metroidvania'],
  links: [{ url: 'https://twitch.tv/videos/1', label: 'Part 1' }, { url: 'https://youtu.be/2' }],
  cover: 'https://images.igdb.com/x.jpg',
  notes: 'Great',
  rating: '7.5',
  deaths: 120,
  reloads: 4,
  igdb_id: 14593,
  created_at: '2026-12-04T21:47:23.139Z',
  updated_at: '2026-12-10T10:00:00.000Z',
};

test('rowToGame maps every column to the Game fields', () => {
  assert.deepEqual(rowToGame(FULL), {
    id: 'a1',
    title: 'Hollow Knight',
    altTitles: 'HK',
    year: 2026,
    month: 11,
    endYear: 2026,
    endMonth: 12,
    status: 'completed',
    tags: ['Metroidvania'],
    links: [{ url: 'https://twitch.tv/videos/1', label: 'Part 1' }, { url: 'https://youtu.be/2' }],
    cover: 'https://images.igdb.com/x.jpg',
    notes: 'Great',
    rating: 7.5,
    deaths: 120,
    reloads: 4,
    igdbId: 14593,
    createdAt: '2026-12-04T21:47:23.139Z',
    updatedAt: '2026-12-10T10:00:00.000Z',
  });
});

test('rowToGame turns empty columns into the data.json defaults', () => {
  const g = rowToGame({
    ...FULL, alt_titles: null, month: null, end_year: null, end_month: null, tags: null, links: null,
    cover: null, notes: null, rating: null, deaths: null, reloads: null, igdb_id: null,
  });
  assert.equal(g.altTitles, '');
  assert.equal(g.month, null);
  assert.equal(g.endYear, null);
  assert.deepEqual(g.tags, []);
  assert.deepEqual(g.links, []);
  assert.equal(g.cover, '');
  assert.equal(g.notes, '');
  assert.equal(g.rating, null);
  assert.equal(g.deaths, null);
  assert.equal(g.reloads, null);
  assert.equal(g.igdbId, null);
});

test('rowToGame reads numeric columns sent as strings', () => {
  const g = rowToGame({ ...FULL, rating: '10.0', igdb_id: '14593' });
  assert.equal(g.rating, 10);
  assert.equal(g.igdbId, 14593);
});

test('rowToGame keeps only links with a URL', () => {
  const g = rowToGame({ ...FULL, links: [{ url: 'https://a.test' }, { label: 'no url' }, null] });
  assert.deepEqual(g.links, [{ url: 'https://a.test' }]);
});
