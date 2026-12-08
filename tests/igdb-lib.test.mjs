import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQuery, mapGame, corsHeaders } from '../supabase/functions/igdb-search/lib.ts';

test('buildQuery escapes quotes and semicolons', () => {
  const s = buildQuery('Half"Life; 2\\');
  assert.match(s, /^search "HalfLife 2";/);
});
test('buildQuery keeps cyrillic', () => assert.match(buildQuery('Атомик'), /search "Атомик"/));
test('buildQuery has fields, filter and limit', () => {
  assert.equal(buildQuery('zelda'),
    'search "zelda"; fields name,cover.image_id,first_release_date,platforms.abbreviation; where game_type = (0,4,8,9,10,11); limit 20;');
  assert.match(buildQuery('zelda', 5), /limit 5;$/);
});
test('buildQuery trims to 60 chars', () => {
  const m = buildQuery('a'.repeat(100)).match(/search "(a+)"/);
  assert.equal(m[1].length, 60);
});
test('mapGame builds cover url and year', () => {
  assert.deepEqual(mapGame({ id: 1, name: 'X', cover: { image_id: 'abc' }, first_release_date: 1676937600, platforms: [{ abbreviation: 'PC' }] }),
    { igdb_id: 1, name: 'X', cover_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/abc.jpg', release_year: 2023, platforms: ['PC'] });
});
test('mapGame tolerates missing cover/date/platforms', () => {
  assert.deepEqual(mapGame({ id: 2, name: 'Y' }),
    { igdb_id: 2, name: 'Y', cover_url: null, release_year: null, platforms: [] });
});
test('mapGame skips platforms without abbreviation', () => {
  assert.deepEqual(mapGame({ id: 3, name: 'Z', platforms: [{ abbreviation: 'PC' }, {}] }).platforms, ['PC']);
});
test('corsHeaders echoes allowed origin, falls back otherwise', () => {
  assert.equal(corsHeaders('http://localhost:8000')['Access-Control-Allow-Origin'], 'http://localhost:8000');
  assert.equal(corsHeaders('https://levellagg.github.io')['Access-Control-Allow-Origin'], 'https://levellagg.github.io');
  assert.equal(corsHeaders('https://evil.com')['Access-Control-Allow-Origin'], 'https://levellagg.github.io');
  assert.equal(corsHeaders(null)['Access-Control-Allow-Origin'], 'https://levellagg.github.io');
  const h = corsHeaders(null);
  assert.equal(h['Access-Control-Allow-Headers'], 'authorization, x-client-info, apikey, content-type');
  assert.equal(h['Access-Control-Allow-Methods'], 'POST, OPTIONS');
});

import { cleanQuery, mapGames } from '../supabase/functions/igdb-search/lib.ts';
test('cleanQuery strips specials, newlines, trims, caps 60', () => {
  assert.equal(cleanQuery('  a"b;c\\d\r\ne  '), 'abcd e');
  assert.equal(cleanQuery('";\\').length, 0);
  assert.equal(cleanQuery('x'.repeat(100)).length, 60);
});
test('mapGames skips rows without id or name', () => {
  const out = mapGames([{ id: 1, name: 'A' }, { name: 'B' }, { id: 3 }, null, { id: 4, name: '' }]);
  assert.deepEqual(out.map((g) => g.igdb_id), [1]);
});

import { makeTtlCache, bearerToken, cacheKey } from '../supabase/functions/igdb-search/lib.ts';

test('makeTtlCache: get/set and expiry', () => {
  let t = 1000;
  const c = makeTtlCache(100, 10, () => t);
  assert.equal(c.get('a'), undefined);
  c.set('a', [1]);
  assert.deepEqual(c.get('a'), [1]);
  t += 99;
  assert.deepEqual(c.get('a'), [1]);
  t += 1;
  assert.equal(c.get('a'), undefined, 'expired at ttl');
  assert.equal(c.size(), 0, 'expired entry removed');
});
test('makeTtlCache: evicts oldest beyond max', () => {
  const c = makeTtlCache(1000, 2, () => 0);
  c.set('a', 1); c.set('b', 2); c.set('c', 3);
  assert.equal(c.size(), 2);
  assert.equal(c.get('a'), undefined);
  assert.equal(c.get('b'), 2);
  assert.equal(c.get('c'), 3);
  // re-setting an existing key refreshes it instead of growing
  c.set('b', 22); c.set('d', 4);
  assert.equal(c.get('c'), undefined);
  assert.equal(c.get('b'), 22);
  assert.equal(c.get('d'), 4);
});
test('cacheKey: cleaned, lowercased', () => {
  assert.equal(cacheKey('  Zelda;  '), 'zelda');
  assert.equal(cacheKey('ЗЕЛЬДА'), 'зельда');
});
test('bearerToken parses Authorization header', () => {
  assert.equal(bearerToken('Bearer abc.def'), 'abc.def');
  assert.equal(bearerToken('bearer  xyz '), 'xyz');
  assert.equal(bearerToken(null), null);
  assert.equal(bearerToken(''), null);
  assert.equal(bearerToken('Basic abc'), null);
  assert.equal(bearerToken('Bearer '), null);
});
