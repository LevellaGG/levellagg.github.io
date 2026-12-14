import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeDb, asOwner, addUser, addGame } from './db-helpers.mjs';

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const SEED = read('../supabase/seed.sql');
const RESET = read('../supabase/reset.sql');

async function withDb(fn) {
  const db = await makeDb();
  try { await asOwner(db); await fn(db); } finally { await db.close(); }
}

test('seed is re-runnable', async () => {
  await withDb(async (db) => {
    await db.exec(SEED);
    await db.exec(SEED);
    const r = await db.query('select status from rounds order by id');
    assert.deepEqual(r.rows.map((x) => x.status), ['done', 'open']);
    const u = await db.query("select count(*)::int n from auth.users where email like '%@example.test'");
    assert.equal(u.rows[0].n, 8);
    const p = await db.query("select twitch_name from profiles order by twitch_name");
    assert.equal(p.rows.length, 8);
    assert.equal(p.rows[0].twitch_name, 'FakeViewer1');
    const g = await db.query('select count(*)::int n from games where igdb_id >= 9000000');
    assert.equal(g.rows[0].n, 8);
    const w = await db.query("select winner_igdb_id from rounds where status = 'done'");
    assert.equal(String(w.rows[0].winner_igdb_id), '9000001');
  });
});

test('seed tally has 5 games with 3/2/1/1/1', async () => {
  await withDb(async (db) => {
    await db.exec(SEED);
    const { rows } = await db.query(
      `select vote_count::int c from round_tally
        where round_id = (select id from rounds where status = 'open') order by vote_count desc`);
    assert.deepEqual(rows.map((r) => r.c), [3, 2, 1, 1, 1]);
  });
});

test('seed stakes and credits: points per game and what each viewer has left', async () => {
  await withDb(async (db) => {
    await db.exec(SEED);
    const { rows } = await db.query(
      `select points::int p from round_tally
        where round_id = (select id from rounds where status = 'open') order by points desc`);
    assert.deepEqual(rows.map((r) => r.p), [18000, 12000, 11000, 4000, 3000]);
    await db.query("select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false)");
    assert.equal(Number((await db.query('select my_credits() c')).rows[0].c), 5000);
  });
});

test('reset leaves real user and admin', async () => {
  await withDb(async (db) => {
    const REAL = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    await addUser(db, REAL, 'RealPerson');
    await db.query("update auth.users set email = 'real@streamer.com' where id = $1", [REAL]);
    await db.query('insert into admins (user_id) values ($1)', [REAL]);
    await addGame(db, 123, 'Cached Real Game');
    await db.exec(SEED);
    await db.exec(RESET);
    assert.equal((await db.query('select count(*)::int n from auth.users')).rows[0].n, 1);
    assert.equal((await db.query('select count(*)::int n from admins')).rows[0].n, 1);
    assert.equal((await db.query('select count(*)::int n from profiles')).rows[0].n, 1);
    assert.equal((await db.query('select count(*)::int n from auth.identities')).rows[0].n, 1);
    for (const t of ['rounds', 'votes', 'round_rejections', 'point_credits']) {
      assert.equal((await db.query(`select count(*)::int n from ${t}`)).rows[0].n, 0, t);
    }
    const g = await db.query('select igdb_id from games');
    assert.deepEqual(g.rows.map((r) => String(r.igdb_id)), ['123']);
  });
});

test('seed prefers cached real games with covers', async () => {
  await withDb(async (db) => {
    await db.query(`insert into games (igdb_id, name, cover_url, fetched_at) values
      (101, 'Real A', 'https://images.igdb.com/a.jpg', now() - interval '1 hour'),
      (102, 'Real B', 'https://images.igdb.com/b.jpg', now()),
      (103, 'No Cover', null, now())`);
    await db.exec(SEED);
    const w = await db.query("select winner_igdb_id from rounds where status = 'done'");
    assert.equal(String(w.rows[0].winner_igdb_id), '102'); // newest real game = slot 1
    const { rows } = await db.query(
      `select igdb_id::text id, vote_count::int c from round_tally
        where round_id = (select id from rounds where status = 'open') order by vote_count desc`);
    assert.deepEqual(rows.map((r) => r.c), [3, 2, 1, 1, 1]);
    assert.deepEqual(rows.slice(0, 2).map((r) => r.id), ['102', '101']);
    assert.ok(!rows.some((r) => r.id === '103'));
  });
});
