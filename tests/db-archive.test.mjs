import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb, asUser, asAnon, asOwner, addUser } from './db-helpers.mjs';

const ADMIN = '00000000-0000-0000-0000-00000000000a';
const U1 = '11111111-1111-1111-1111-111111111111';
const MISSING = '99999999-9999-9999-9999-999999999999';

const importSql = readFileSync(new URL('../supabase/archive-import.sql', import.meta.url), 'utf8');

// Fresh db: an admin and a viewer, archive empty.
async function setup() {
  const db = await makeDb();
  await addUser(db, ADMIN, 'Streamer');
  await addUser(db, U1, 'Viewer1');
  await asOwner(db);
  await db.query('insert into admins (user_id) values ($1)', [ADMIN]);
  return { db };
}

async function withSetup(fn) {
  const ctx = await setup();
  try { await fn(ctx); } finally { await ctx.db.close(); }
}

// Add a game as the admin; returns the new row.
async function addGame(db, title = 'Game A', igdbId = null, cover = null) {
  await asUser(db, ADMIN);
  const { rows } = await db.query('select * from archive_add_game($1, $2, $3)', [title, igdbId, cover]);
  return rows[0];
}

async function setDetails(db, id, { tags = [], rating = null, deaths = null, reloads = null, notes = null } = {}) {
  const { rows } = await db.query('select * from archive_set_details($1, $2, $3, $4, $5, $6)',
    [id, tags, rating, deaths, reloads, notes]);
  return rows[0];
}

// The current month as the database sees it (UTC)
async function nowYm(db) {
  const { rows } = await db.query(
    "select extract(year from now())::int as y, extract(month from now())::int as m");
  return rows[0];
}

test('anyone can read the archive', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  await asAnon(db);
  assert.equal((await db.query('select id from archive_games')).rows.length, 1);
  await asUser(db, U1);
  assert.equal((await db.query('select id from archive_games where id = $1', [g.id])).rows.length, 1);
}));

test('anon and viewers cannot write the table directly', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  for (const as of [() => asAnon(db), () => asUser(db, U1)]) {
    await as();
    await assert.rejects(db.query("insert into archive_games (title, year, status) values ('X', 2026, 'planned')"));
    await assert.rejects(db.query("update archive_games set title = 'X' where id = $1", [g.id]));
    await assert.rejects(db.query('delete from archive_games where id = $1', [g.id]));
  }
}));

test('every archive RPC refuses a viewer', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  await asUser(db, U1);
  const calls = [
    ['select archive_add_game($1, null, null)', ['X']],
    ['select archive_set_status($1, $2)', [g.id, 'completed']],
    ['select archive_set_period($1, 2025, 1, null, null)', [g.id]],
    ['select archive_set_details($1, $2, null, null, null, null)', [g.id, []]],
    ['select archive_add_link($1, $2, null)', [g.id, 'https://twitch.tv/x']],
    ['select archive_remove_link($1, 0)', [g.id]],
    ['select archive_set_link($1, 0, $2, null)', [g.id, 'https://twitch.tv/x']],
    ['select archive_delete_game($1)', [g.id]],
  ];
  for (const [sql, args] of calls) await assert.rejects(db.query(sql, args), /not_admin/, sql);
}));

test('anon cannot call the archive RPCs at all', () => withSetup(async ({ db }) => {
  await asAnon(db);
  await assert.rejects(db.query("select archive_add_game('X', null, null)"));
}));

test('admin adds a game: in progress from the current month', () => withSetup(async ({ db }) => {
  const g = await addGame(db, '  Hollow Knight  ', 14593, 'https://images.igdb.com/x.jpg');
  const { y, m } = await nowYm(db);
  assert.equal(g.title, 'Hollow Knight');
  assert.equal(g.status, 'in_progress');
  assert.equal(g.year, y);
  assert.equal(g.month, m);
  assert.equal(g.end_year, null);
  assert.equal(Number(g.igdb_id), 14593);
  assert.equal(g.cover, 'https://images.igdb.com/x.jpg');
  assert.deepEqual(g.tags, []);
  assert.deepEqual(g.links, []);
}));

test('a game needs a title', () => withSetup(async ({ db }) => {
  await asUser(db, ADMIN);
  await assert.rejects(db.query("select archive_add_game('   ', null, null)"), /archive_bad_value/);
}));

test('a cover must be an http(s) URL', () => withSetup(async ({ db }) => {
  await asUser(db, ADMIN);
  await assert.rejects(db.query("select archive_add_game('X', null, 'javascript:alert(1)')"), /archive_bad_url/);
}));

test('completed and dropped set the end month, in progress and planned clear it', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  const { y, m } = await nowYm(db);
  const set = async s => (await db.query('select * from archive_set_status($1, $2)', [g.id, s])).rows[0];

  let r = await set('completed');
  assert.equal(r.status, 'completed');
  assert.equal(r.end_year, y);
  assert.equal(r.end_month, m);

  r = await set('in_progress');
  assert.equal(r.end_year, null);
  assert.equal(r.end_month, null);

  r = await set('dropped');
  assert.equal(r.end_year, y);

  r = await set('planned');
  assert.equal(r.end_year, null);
}));

test('switching between completed and dropped keeps the end month', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  await db.query('select archive_set_status($1, $2)', [g.id, 'completed']);
  await asOwner(db);
  await db.query('update archive_games set end_year = 2025, end_month = 3 where id = $1', [g.id]);
  await asUser(db, ADMIN);
  const r = (await db.query('select * from archive_set_status($1, $2)', [g.id, 'dropped'])).rows[0];
  assert.equal(r.end_year, 2025);
  assert.equal(r.end_month, 3);
}));

test('an unknown status is refused', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  await assert.rejects(db.query('select archive_set_status($1, $2)', [g.id, 'finished']), /archive_bad_value/);
}));

test('details can be set and cleared', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  let r = await setDetails(db, g.id, { tags: ['RPG', 'Souls'], rating: 7.5, deaths: 42, reloads: 3, notes: ' Great ' });
  assert.deepEqual(r.tags, ['RPG', 'Souls']);
  assert.equal(Number(r.rating), 7.5);
  assert.equal(r.deaths, 42);
  assert.equal(r.reloads, 3);
  assert.equal(r.notes, 'Great');

  r = await setDetails(db, g.id, { notes: '   ' });
  assert.deepEqual(r.tags, []);
  assert.equal(r.rating, null);
  assert.equal(r.deaths, null);
  assert.equal(r.reloads, null);
  assert.equal(r.notes, null);
}));

test('tags are trimmed, de-duplicated and empty ones dropped', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  const r = await setDetails(db, g.id, { tags: [' a ', 'a', '', '  ', 'b'] });
  assert.deepEqual(r.tags, ['a', 'b']);
}));

test('ratings are whole or half numbers from 1 to 10', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  for (const ok of [1, 1.5, 7.5, 10]) assert.equal(Number((await setDetails(db, g.id, { rating: ok })).rating), ok);
  for (const bad of [7.3, 0.5, 0, 10.5, 11]) {
    await assert.rejects(setDetails(db, g.id, { rating: bad }), /archive_bad_value/, String(bad));
  }
}));

test('negative deaths and reloads are refused', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  await assert.rejects(setDetails(db, g.id, { deaths: -1 }), /archive_bad_value/);
  await assert.rejects(setDetails(db, g.id, { reloads: -1 }), /archive_bad_value/);
  assert.equal((await setDetails(db, g.id, { deaths: 0, reloads: 0 })).deaths, 0);
}));

test('too many tags, a long tag or a long review are refused', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  const many = Array.from({ length: 21 }, (_, i) => `t${i}`);
  await assert.rejects(setDetails(db, g.id, { tags: many }), /archive_bad_value/);
  await assert.rejects(setDetails(db, g.id, { tags: ['x'.repeat(41)] }), /archive_bad_value/);
  await assert.rejects(setDetails(db, g.id, { notes: 'x'.repeat(5001) }), /archive_bad_value/);
}));

test('links are added in order and removed by index', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  const add = async (url, label) => (await db.query('select * from archive_add_link($1, $2, $3)', [g.id, url, label])).rows[0];
  await add('https://twitch.tv/videos/1', 'Part 1');
  let r = await add(' https://youtu.be/2 ', '  ');
  assert.deepEqual(r.links, [{ url: 'https://twitch.tv/videos/1', label: 'Part 1' }, { url: 'https://youtu.be/2' }]);

  r = (await db.query('select * from archive_remove_link($1, 0)', [g.id])).rows[0];
  assert.deepEqual(r.links, [{ url: 'https://youtu.be/2' }]);
  await assert.rejects(db.query('select archive_remove_link($1, 5)', [g.id]), /archive_bad_value/);
}));

test('a link is changed in place', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  await db.query('select archive_add_link($1, $2, $3)', [g.id, 'https://twitch.tv/videos/1', 'Part 1']);
  await db.query('select archive_add_link($1, $2, null)', [g.id, 'https://youtu.be/2']);
  const set = async (i, url, label) => (await db.query('select * from archive_set_link($1, $2, $3, $4)', [g.id, i, url, label])).rows[0];

  let r = await set(0, ' https://twitch.tv/videos/9 ', '  ');
  assert.deepEqual(r.links, [{ url: 'https://twitch.tv/videos/9' }, { url: 'https://youtu.be/2' }]);
  r = await set(1, 'https://youtu.be/3', 'Finale');
  assert.deepEqual(r.links, [{ url: 'https://twitch.tv/videos/9' }, { url: 'https://youtu.be/3', label: 'Finale' }]);

  await assert.rejects(set(2, 'https://x.test', null), /archive_bad_value/);
  await assert.rejects(set(-1, 'https://x.test', null), /archive_bad_value/);
  await assert.rejects(set(0, 'javascript:alert(1)', null), /archive_bad_url/);
  await assert.rejects(set(0, 'https://x.test', 'x'.repeat(101)), /archive_bad_value/);
  await assert.rejects(db.query('select archive_set_link($1, 0, $2, null)', [MISSING, 'https://x.test']), /archive_game_not_found/);
}));

test('admin deletes a game', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  const other = await addGame(db, 'Other');
  await db.query('select archive_delete_game($1)', [g.id]);
  const ids = (await db.query('select id from archive_games')).rows.map(r => r.id);
  assert.ok(!ids.includes(g.id));
  assert.ok(ids.includes(other.id));
  await assert.rejects(db.query('select archive_delete_game($1)', [g.id]), /archive_game_not_found/);
}));

test('only http(s) links are accepted', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  for (const bad of ['ftp://x', 'javascript:alert(1)', 'twitch.tv/x', '']) {
    await assert.rejects(db.query('select archive_add_link($1, $2, null)', [g.id, bad]), /archive_bad_url/, bad);
  }
}));

test('edits bump updated_at', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  await asOwner(db);
  await db.query("update archive_games set updated_at = now() - interval '1 day' where id = $1", [g.id]);
  await asUser(db, ADMIN);
  const r = (await db.query('select * from archive_set_status($1, $2)', [g.id, 'planned'])).rows[0];
  assert.ok(new Date(r.updated_at) > new Date(Date.now() - 60_000));
}));

test('an unknown game id is reported', () => withSetup(async ({ db }) => {
  await asUser(db, ADMIN);
  await assert.rejects(db.query('select archive_set_status($1, $2)', [MISSING, 'planned']), /archive_game_not_found/);
  await assert.rejects(db.query('select archive_add_link($1, $2, null)', [MISSING, 'https://x.test']), /archive_game_not_found/);
}));

test('the import adds the current games once', () => withSetup(async ({ db }) => {
  await asOwner(db);
  await db.exec(importSql);
  await db.exec(importSql);
  const { rows } = await db.query('select id, title, status, cover from archive_games order by title');
  assert.deepEqual(rows.map(r => r.title), ['Atomic Heart', 'The Last of Us Part I']);
  const json = JSON.parse(readFileSync(new URL('../public/data.json', import.meta.url), 'utf8'));
  for (const g of json.games) {
    const row = rows.find(r => r.id === g.id);
    assert.ok(row, g.title);
    assert.equal(row.status, g.status);
    assert.equal(row.cover, g.cover);
  }
}));

const setPeriod = async (db, id, y, m, ey, em) =>
  (await db.query('select * from archive_set_period($1, $2, $3, $4, $5)', [id, y, m, ey, em])).rows[0];

test('the admin moves a completed game to another year: start and end months', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  await db.query('select archive_set_status($1, $2)', [g.id, 'completed']);
  const r = await setPeriod(db, g.id, 2025, 11, 2026, 2);
  assert.deepEqual([r.year, r.month, r.end_year, r.end_month], [2025, 11, 2026, 2]);
  // months may be unknown
  const r2 = await setPeriod(db, g.id, 2024, null, 2024, null);
  assert.deepEqual([r2.year, r2.month, r2.end_year, r2.end_month], [2024, null, 2024, null]);
}));

test('a game still in progress or planned has no end', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  const r = await setPeriod(db, g.id, 2025, 5, null, null);
  assert.deepEqual([r.year, r.month, r.end_year, r.end_month], [2025, 5, null, null]);
  await assert.rejects(setPeriod(db, g.id, 2025, 5, 2025, 6), /archive_bad_value/);
}));

test('the period is checked: real months and years, the end not before the start', () => withSetup(async ({ db }) => {
  const g = await addGame(db);
  await db.query('select archive_set_status($1, $2)', [g.id, 'dropped']);
  const { y } = await nowYm(db);
  for (const args of [
    [null, 1, 2025, 1], [1999, 1, 2025, 1], [y + 2, 1, y + 2, 1], [2025, 13, 2025, 1], [2025, 0, 2025, 1],
    [2025, 5, 2025, 4], [2025, 5, 2024, null], [2025, 5, null, null], [2025, 5, 2025, 13],
  ]) {
    await assert.rejects(setPeriod(db, g.id, ...args), /archive_bad_value/, JSON.stringify(args));
  }
  // same month, or an unknown month in the same year, is fine
  await setPeriod(db, g.id, 2025, 5, 2025, 5);
  await setPeriod(db, g.id, 2025, 5, 2025, null);
  await assert.rejects(setPeriod(db, MISSING, 2025, 1, null, null), /archive_game_not_found/);
}));
