import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, asUser, asAnon, asOwner, addUser, addGame } from './db-helpers.mjs';

const U1 = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';

// Fresh db with two users, two games and one open round (created as owner).
async function setup() {
  const db = await makeDb();
  await addUser(db, U1, 'Viewer1');
  await addUser(db, U2, 'Viewer2');
  await addGame(db, 100, 'Game A');
  await addGame(db, 200, 'Game B');
  await asOwner(db);
  const { rows } = await db.query("insert into rounds (title, status) values ('R1', 'open') returning id");
  return { db, roundId: rows[0].id };
}

async function withSetup(fn) {
  const ctx = await setup();
  try { await fn(ctx); } finally { await ctx.db.close(); }
}

async function voteCount(db, roundId) {
  await asOwner(db);
  const { rows } = await db.query('select user_id, igdb_id from votes where round_id = $1', [roundId]);
  return rows;
}

test('profile is created from twitch metadata', () => withSetup(async ({ db }) => {
  const { rows } = await db.query('select twitch_name, avatar_url from profiles where id = $1', [U1]);
  assert.equal(rows[0].twitch_name, 'Viewer1');
  assert.equal(rows[0].avatar_url, 'https://cdn.test/Viewer1.png');
  // identity update (Twitch login refresh) updates the profile
  await db.query(`update auth.identities set identity_data = '{"name":"Renamed","picture":"p.png"}' where user_id = $1`, [U1]);
  const after = await db.query('select twitch_name, avatar_url from profiles where id = $1', [U1]);
  assert.deepEqual(after.rows[0], { twitch_name: 'Renamed', avatar_url: 'p.png' });
}));

test('user-editable raw_user_meta_data does not change the profile', () => withSetup(async ({ db }) => {
  await db.query(`update auth.users set raw_user_meta_data = '{"nickname":"Forged","avatar_url":"x.png"}' where id = $1`, [U1]);
  const { rows } = await db.query('select twitch_name, avatar_url from profiles where id = $1', [U1]);
  assert.deepEqual(rows[0], { twitch_name: 'Viewer1', avatar_url: 'https://cdn.test/Viewer1.png' });
}));

test('non-twitch identities do not touch profiles', () => withSetup(async ({ db }) => {
  await db.query(`insert into auth.identities (user_id, provider, provider_id, identity_data)
                  values ($1, 'email', 'e1', '{"name":"Other"}')`, [U1]);
  const { rows } = await db.query('select twitch_name from profiles where id = $1', [U1]);
  assert.equal(rows[0].twitch_name, 'Viewer1');
}));

test('anon can read rounds, votes, games, profiles', () => withSetup(async ({ db, roundId }) => {
  await asUser(db, U1);
  await db.query('insert into votes (round_id, igdb_id) values ($1, 100)', [roundId]);
  await asAnon(db);
  for (const t of ['rounds', 'votes', 'games', 'profiles', 'round_rejections']) {
    const { rows } = await db.query(`select count(*)::int as n from ${t}`);
    assert.ok(rows[0].n >= (t === 'round_rejections' ? 0 : 1), `${t} readable`);
  }
  // admins is not readable by clients
  await assert.rejects(db.query('select * from admins'), /permission denied/);
}));

test('anon cannot vote', () => withSetup(async ({ db, roundId }) => {
  await asAnon(db);
  await assert.rejects(
    db.query('insert into votes (round_id, user_id, igdb_id) values ($1, $2, 100)', [roundId, U1]),
    /permission denied|row-level security/
  );
}));

test('user votes once per round', () => withSetup(async ({ db, roundId }) => {
  await asUser(db, U1);
  await db.query('insert into votes (round_id, igdb_id) values ($1, 100)', [roundId]);
  await assert.rejects(
    db.query('insert into votes (round_id, igdb_id) values ($1, 200)', [roundId]),
    /duplicate key value violates unique constraint "votes_pkey"/
  );
}));

test('user cannot vote as someone else', () => withSetup(async ({ db, roundId }) => {
  await asUser(db, U1);
  await assert.rejects(
    db.query('insert into votes (round_id, user_id, igdb_id) values ($1, $2, 100)', [roundId, U2]),
    /permission denied/ // user_id is not an insertable column (it defaults to auth.uid())
  );
}));

test('changing pick moves the vote', () => withSetup(async ({ db, roundId }) => {
  await asUser(db, U1);
  await db.query('insert into votes (round_id, igdb_id) values ($1, 100)', [roundId]);
  await db.query('update votes set igdb_id = 200 where round_id = $1 and user_id = $2', [roundId, U1]);
  const rows = await voteCount(db, roundId);
  assert.equal(rows.length, 1);
  assert.equal(Number(rows[0].igdb_id), 200);
}));

test('user can withdraw while open', () => withSetup(async ({ db, roundId }) => {
  await asUser(db, U1);
  await db.query('insert into votes (round_id, igdb_id) values ($1, 100)', [roundId]);
  const res = await db.query('delete from votes where round_id = $1', [roundId]);
  assert.equal(res.affectedRows, 1);
  assert.equal((await voteCount(db, roundId)).length, 0);
}));

test('vote insert after close_round fails', () => withSetup(async ({ db, roundId }) => {
  await asUser(db, U1);
  await db.query('insert into votes (round_id, igdb_id) values ($1, 100)', [roundId]);
  await asOwner(db);
  await db.query("update rounds set status = 'closed', closed_at = now() where id = $1", [roundId]);

  await asUser(db, U2);
  await assert.rejects(
    db.query('insert into votes (round_id, igdb_id) values ($1, 100)', [roundId]),
    /row-level security/
  );
  await asUser(db, U1);
  const upd = await db.query('update votes set igdb_id = 200 where round_id = $1', [roundId]);
  assert.equal(upd.affectedRows, 0);
  const del = await db.query('delete from votes where round_id = $1', [roundId]);
  assert.equal(del.affectedRows, 0);
  const rows = await voteCount(db, roundId);
  assert.equal(rows.length, 1);
  assert.equal(Number(rows[0].igdb_id), 100);
}));

test('vote round_id and user_id cannot be updated', () => withSetup(async ({ db, roundId }) => {
  await asOwner(db);
  await db.query("update rounds set status = 'closed' where id = $1", [roundId]);
  const r2 = (await db.query("insert into rounds (title, status) values ('R2', 'open') returning id")).rows[0].id;
  await asUser(db, U1);
  await db.query('insert into votes (round_id, igdb_id) values ($1, 100)', [r2]);
  await assert.rejects(
    db.query('update votes set round_id = $1 where round_id = $2', [roundId, r2]),
    /permission denied/
  );
  await assert.rejects(
    db.query('update votes set user_id = $1 where round_id = $2', [U2, r2]),
    /permission denied/
  );
}));

test('moving a vote out of a closed round fails', () => withSetup(async ({ db, roundId }) => {
  await asUser(db, U1);
  await db.query('insert into votes (round_id, igdb_id) values ($1, 100)', [roundId]);
  await asOwner(db);
  await db.query("update rounds set status = 'done' where id = $1", [roundId]);
  const r2 = (await db.query("insert into rounds (title, status) values ('R2', 'open') returning id")).rows[0].id;
  await asUser(db, U1);
  await assert.rejects(
    db.query('update votes set round_id = $1 where round_id = $2', [r2, roundId]),
    /permission denied/
  );
  const rows = await voteCount(db, roundId);
  assert.equal(rows.length, 1);
  assert.equal((await voteCount(db, r2)).length, 0);
}));

test('vote for rejected game fails', () => withSetup(async ({ db, roundId }) => {
  await asOwner(db);
  await db.query('insert into round_rejections (round_id, igdb_id) values ($1, 100)', [roundId]);
  await asUser(db, U1);
  await assert.rejects(
    db.query('insert into votes (round_id, igdb_id) values ($1, 100)', [roundId]),
    /row-level security/
  );
}));

test('vote for unknown game fails', () => withSetup(async ({ db, roundId }) => {
  await asUser(db, U1);
  await assert.rejects(
    db.query('insert into votes (round_id, igdb_id) values ($1, 999)', [roundId]),
    /foreign key constraint/
  );
}));

test('only one open round', () => withSetup(async ({ db }) => {
  await asOwner(db);
  await assert.rejects(
    db.query("insert into rounds (title, status) values ('R2', 'open')"),
    /duplicate key value violates unique constraint "one_open_round"/
  );
  await assert.rejects(
    db.query("insert into rounds (title, status) values ('R3', 'bogus')"),
    /check constraint/
  );
}));

test('client cannot write games or rounds', () => withSetup(async ({ db, roundId }) => {
  const denied = /permission denied|row-level security/;
  await asUser(db, U1);
  await assert.rejects(db.query("insert into games (igdb_id, name) values (300, 'Fake')"), denied);
  await assert.rejects(db.query("insert into rounds (title, status) values ('X', 'closed')"), denied);
  await assert.rejects(db.query("update rounds set status = 'closed' where id = $1", [roundId]), denied);
  await assert.rejects(db.query('insert into round_rejections (round_id, igdb_id) values ($1, 100)', [roundId]), denied);
  await assert.rejects(db.query('insert into admins (user_id) values ($1)', [U1]), denied);
  await assert.rejects(db.query("update profiles set twitch_name = 'Hacked' where id = $1", [U1]), denied);
}));

test('is_admin reflects the admins table', () => withSetup(async ({ db }) => {
  await asUser(db, U1);
  assert.equal((await db.query('select is_admin() as a')).rows[0].a, false);
  await asOwner(db);
  await db.query('insert into admins (user_id) values ($1)', [U1]);
  await asUser(db, U1);
  assert.equal((await db.query('select is_admin() as a')).rows[0].a, true);
  await asUser(db, U2);
  assert.equal((await db.query('select is_admin() as a')).rows[0].a, false);
}));

test('schema.sql is re-runnable', () => withSetup(async ({ db }) => {
  const { readFileSync } = await import('node:fs');
  await asOwner(db);
  await db.exec(readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));
  const { rows } = await db.query('select count(*)::int as n from profiles');
  assert.equal(rows[0].n, 2);
}));

test('client cannot set created_at or user_id on insert', () => withSetup(async ({ db, roundId }) => {
  await asUser(db, U1);
  await assert.rejects(
    db.query("insert into votes (round_id, igdb_id, created_at) values ($1, 100, '2000-01-01')", [roundId]),
    /permission denied/
  );
  await assert.rejects(
    db.query('insert into votes (round_id, user_id, igdb_id) values ($1, $2, 100)', [roundId, U1]),
    /permission denied/
  );
  assert.equal((await voteCount(db, roundId)).length, 0);
}));

test('changing pick resets created_at, so first backer reflects current votes', () => withSetup(async ({ db, roundId }) => {
  // U1 votes A early, U2 votes B, then U1 moves to B: U2 is the earliest current backer of B.
  await asUser(db, U1);
  await db.query('insert into votes (round_id, igdb_id) values ($1, 100)', [roundId]);
  await asOwner(db);
  await db.query("update votes set created_at = now() - interval '1 hour' where user_id = $1", [U1]);
  await asUser(db, U2);
  await db.query('insert into votes (round_id, igdb_id) values ($1, 200)', [roundId]);
  // pin U2's vote a minute back: on a coarse clock (Windows) U2's insert and U1's
  // move below could otherwise get the same timestamp and tie
  await asOwner(db);
  await db.query("update votes set created_at = now() - interval '1 minute' where user_id = $1", [U2]);
  await asUser(db, U1);
  const before = (await db.query('select created_at from votes where user_id = $1', [U1])).rows[0].created_at;
  await db.query('update votes set igdb_id = 200 where round_id = $1 and user_id = $2', [roundId, U1]);
  const after = (await db.query('select created_at from votes where user_id = $1', [U1])).rows[0].created_at;
  assert.ok(after > before, 'created_at moved forward');
  const { rows } = await db.query('select igdb_id, vote_count, first_name from round_tally where round_id = $1', [roundId]);
  assert.equal(rows.length, 1);
  assert.equal(Number(rows[0].igdb_id), 200);
  assert.equal(Number(rows[0].vote_count), 2);
  assert.equal(rows[0].first_name, 'Viewer2');
}));

test('updating a vote to the same game keeps created_at', () => withSetup(async ({ db, roundId }) => {
  await asUser(db, U1);
  await db.query('insert into votes (round_id, igdb_id) values ($1, 100)', [roundId]);
  const before = (await db.query('select created_at from votes where user_id = $1', [U1])).rows[0].created_at;
  await db.query('update votes set igdb_id = 100 where round_id = $1', [roundId]);
  const after = (await db.query('select created_at from votes where user_id = $1', [U1])).rows[0].created_at;
  assert.equal(after.getTime(), before.getTime());
}));

test('user without a twitch identity (no profile) cannot vote', () => withSetup(async ({ db, roundId }) => {
  const U3 = '33333333-3333-3333-3333-333333333333';
  await asOwner(db);
  await db.query("insert into auth.users (id, email, aud, role) values ($1, 'mail@example.test', 'authenticated', 'authenticated')", [U3]);
  await db.query("insert into auth.identities (user_id, provider, provider_id, identity_data) values ($1, 'email', 'e3', '{}')", [U3]);
  await asUser(db, U3);
  await assert.rejects(
    db.query('insert into votes (round_id, igdb_id) values ($1, 100)', [roundId]),
    /row-level security/
  );
  // and cannot update a vote that somehow exists
  await asOwner(db);
  await db.query('insert into votes (round_id, user_id, igdb_id) values ($1, $2, 100)', [roundId, U3]);
  await asUser(db, U3);
  const upd = await db.query('update votes set igdb_id = 200 where round_id = $1', [roundId]);
  assert.equal(upd.affectedRows, 0);
}));

test('service_role (edge function) can upsert games', async () => {
  const db = await makeDb();
  try {
    await db.exec('set role service_role');
    await db.query(
      "insert into games (igdb_id, name, cover_url, release_year, platforms, fetched_at) values (300, 'Game C', null, 2020, '{PC}', now()) " +
      "on conflict (igdb_id) do update set name = excluded.name, fetched_at = excluded.fetched_at");
    await db.query("insert into games (igdb_id, name) values (300, 'Game C v2') on conflict (igdb_id) do update set name = excluded.name");
    const { rows } = await db.query('select name from games where igdb_id = 300');
    assert.equal(rows[0].name, 'Game C v2');
  } finally { await db.close(); }
});
