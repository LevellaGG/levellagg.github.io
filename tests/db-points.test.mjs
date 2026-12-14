import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, asUser, asAnon, asOwner, addUser, addGame } from './db-helpers.mjs';

const ADMIN = '00000000-0000-0000-0000-00000000000a';
const U1 = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';

// Fresh db: an admin, two viewers (Twitch ids twitch-Viewer1 / twitch-Viewer2), three games, one open round.
async function setup() {
  const db = await makeDb();
  await addUser(db, ADMIN, 'Streamer');
  await addUser(db, U1, 'Viewer1');
  await addUser(db, U2, 'Viewer2');
  await addGame(db, 100, 'Game A');
  await addGame(db, 200, 'Game B');
  await addGame(db, 300, 'Game C');
  await asOwner(db);
  await db.query('insert into admins (user_id) values ($1)', [ADMIN]);
  const { rows } = await db.query("insert into rounds (title, status) values ('R', 'open') returning id");
  return { db, r: Number(rows[0].id) };
}

async function withSetup(fn) {
  const ctx = await setup();
  try { await fn(ctx); } finally { await ctx.db.close(); }
}

let redemption = 0;
// A redemption, as the twitch-eventsub function writes it (service role)
async function credit(db, twitchId, credits) {
  await asOwner(db);
  await db.query(
    "insert into point_credits (redemption_id, twitch_user_id, twitch_login, reward_id, credits, redeemed_at) values ($1, $2, $2, 'rw', $3, now())",
    [`red-${++redemption}`, twitchId, credits]);
}

async function balance(db, uuid) {
  await asUser(db, uuid);
  return Number((await db.query('select my_credits() as c')).rows[0].c);
}

async function stake(db, uuid, r, igdb, amount) {
  await asUser(db, uuid);
  return (await db.query('select * from place_stake($1, $2, $3)', [r, igdb, amount])).rows[0];
}

const rejectsWith = (p, code) => assert.rejects(p, (e) => { assert.equal(e.message, code); return true; });

test('the balance is the credits of the viewer\'s Twitch account', () => withSetup(async ({ db }) => {
  assert.equal(await balance(db, U1), 0);
  await credit(db, 'twitch-Viewer1', 1000);
  await credit(db, 'twitch-Viewer1', 5000);
  await credit(db, 'twitch-Viewer2', 3000);
  assert.equal(await balance(db, U1), 6000);
  assert.equal(await balance(db, U2), 3000);
}));

test('a first stake of at least 3000 goes on the wheel and leaves the balance', () => withSetup(async ({ db, r }) => {
  await credit(db, 'twitch-Viewer1', 10000);
  const v = await stake(db, U1, r, 100, 4500);
  assert.equal(Number(v.amount), 4500);
  assert.equal(v.user_id, U1);
  assert.equal(await balance(db, U1), 5500);
  await asAnon(db);
  const t = (await db.query('select points, vote_count from round_tally where round_id = $1', [r])).rows[0];
  assert.equal(Number(t.points), 4500);
  assert.equal(Number(t.vote_count), 1);
}));

test('the stake can be raised on the same game, by any amount', () => withSetup(async ({ db, r }) => {
  await credit(db, 'twitch-Viewer1', 10000);
  await stake(db, U1, r, 100, 3000);
  const v = await stake(db, U1, r, 100, 1);
  assert.equal(Number(v.amount), 3001);
  assert.equal(await balance(db, U1), 6999);
}));

test('stakes of several viewers add up on a game', () => withSetup(async ({ db, r }) => {
  await credit(db, 'twitch-Viewer1', 3000);
  await credit(db, 'twitch-Viewer2', 7000);
  await stake(db, U1, r, 100, 3000);
  await stake(db, U2, r, 100, 7000);
  await asAnon(db);
  const t = (await db.query('select points, vote_count from round_tally where round_id = $1', [r])).rows[0];
  assert.equal(Number(t.points), 10000);
  assert.equal(Number(t.vote_count), 2);
}));

test('stake rules', () => withSetup(async ({ db, r }) => {
  await credit(db, 'twitch-Viewer1', 5000);
  await rejectsWith(stake(db, U1, r, 100, 2999), 'stake_too_small');
  await rejectsWith(stake(db, U1, r, 100, 0), 'bad_amount');
  await rejectsWith(stake(db, U1, r, 100, -5), 'bad_amount');
  await rejectsWith(stake(db, U1, r, 100, null), 'bad_amount');
  await rejectsWith(stake(db, U1, r, 100, 5001), 'not_enough_credits');
  await rejectsWith(stake(db, U1, r, 999, 3000), 'game_not_found');
  await stake(db, U1, r, 100, 3000);
  await rejectsWith(stake(db, U1, r, 200, 1000), 'stake_other_game');
  await rejectsWith(stake(db, U1, r, 100, 2001), 'not_enough_credits');
  await stake(db, U1, r, 100, 2000);
  assert.equal(await balance(db, U1), 0);
}));

test('no stakes outside an open round or on a rejected game', () => withSetup(async ({ db, r }) => {
  await credit(db, 'twitch-Viewer1', 20000);
  await asUser(db, ADMIN);
  await db.query('select reject_game($1, 200)', [r]);
  await rejectsWith(stake(db, U1, r, 200, 3000), 'game_rejected');
  await asUser(db, ADMIN);
  await db.query('select close_round($1)', [r]);
  await rejectsWith(stake(db, U1, r, 100, 3000), 'round_not_open');
  await rejectsWith(stake(db, U1, 9999, 100, 3000), 'round_not_open');
}));

test('anon and accounts without Twitch cannot stake', () => withSetup(async ({ db, r }) => {
  await asAnon(db);
  await assert.rejects(db.query('select place_stake($1, 100, 3000)', [r]), /permission denied/);
  const U3 = '33333333-3333-3333-3333-333333333333';
  await asOwner(db);
  await db.query("insert into auth.users (id, email, aud, role) values ($1, 'mail@example.test', 'authenticated', 'authenticated')", [U3]);
  await rejectsWith(stake(db, U3, r, 100, 3000), 'unauthorized');
  await asUser(db, U3);
  assert.equal(Number((await db.query('select my_credits() as c')).rows[0].c), 0);
}));

test('a rejected game gives its stakes back', () => withSetup(async ({ db, r }) => {
  await credit(db, 'twitch-Viewer1', 5000);
  await stake(db, U1, r, 100, 4000);
  assert.equal(await balance(db, U1), 1000);
  await asUser(db, ADMIN);
  await db.query('select reject_game($1, 100)', [r]);
  assert.equal(await balance(db, U1), 5000);
  // and the viewer may stake on another game
  await stake(db, U1, r, 300, 5000);
}));

test('stakes of a finished round stay spent, also on the winner', () => withSetup(async ({ db, r }) => {
  await credit(db, 'twitch-Viewer1', 5000);
  await credit(db, 'twitch-Viewer2', 3000);
  await stake(db, U1, r, 100, 5000);
  await stake(db, U2, r, 200, 3000);
  await asUser(db, ADMIN);
  await db.query('select close_round($1)', [r]);
  await db.query('select set_round_winner($1, 100)', [r]);
  assert.equal(await balance(db, U1), 0);
  assert.equal(await balance(db, U2), 0);
  // new credits work in the next round
  await credit(db, 'twitch-Viewer2', 3000);
  await asUser(db, ADMIN);
  const r2 = Number((await db.query("select id from open_round('R2')")).rows[0].id);
  await stake(db, U2, r2, 100, 3000);
}));

test('clients cannot write votes, credits or rewards directly', () => withSetup(async ({ db, r }) => {
  const denied = /permission denied|row-level security/;
  for (const as of [() => asAnon(db), () => asUser(db, U1), () => asUser(db, ADMIN)]) {
    await as();
    await assert.rejects(db.query('insert into votes (round_id, igdb_id, amount) values ($1, 100, 3000)', [r]), denied);
    await assert.rejects(db.query("insert into point_credits (redemption_id, twitch_user_id, credits, redeemed_at) values ('x', 'twitch-Viewer1', 99999, now())"), denied);
    await assert.rejects(db.query("insert into point_rewards (reward_id, credits) values ('x', 99999)"), denied);
    await assert.rejects(db.query('select * from point_credits'), denied);
  }
  await credit(db, 'twitch-Viewer1', 3000);
  await stake(db, U1, r, 100, 3000);
  await asUser(db, U1);
  for (const sql of [
    'update votes set amount = 999999 where round_id = $1',
    'update votes set igdb_id = 200 where round_id = $1',
    'delete from votes where round_id = $1',
  ]) {
    const res = await db.query(sql, [r]).catch(e => e);
    assert.ok(res instanceof Error || res.affectedRows === 0, sql);
  }
  await asOwner(db);
  const v = (await db.query('select igdb_id, amount from votes where round_id = $1', [r])).rows[0];
  assert.deepEqual([Number(v.igdb_id), Number(v.amount)], [100, 3000]);
}));

test('a redemption counts once', () => withSetup(async ({ db }) => {
  await asOwner(db);
  const ins = "insert into point_credits (redemption_id, twitch_user_id, credits, redeemed_at) values ('same', 'twitch-Viewer1', 1000, now())";
  await db.query(ins);
  await assert.rejects(db.query(ins), /duplicate key/);
  await db.query(ins.replace('now())', 'now()) on conflict (redemption_id) do nothing'));
  assert.equal(await balance(db, U1), 1000);
}));

test('the service role writes credits and rewards', () => withSetup(async ({ db }) => {
  await asOwner(db);
  await db.exec('set role service_role');
  await db.query("insert into point_rewards (reward_id, credits) values ('r1000', 1000)");
  await db.query("insert into point_credits (redemption_id, twitch_user_id, reward_id, credits, redeemed_at) values ('a', 'twitch-Viewer1', 'r1000', 1000, now())");
  assert.equal(await balance(db, U1), 1000);
}));

test('points_connected tells whether the rewards exist', () => withSetup(async ({ db }) => {
  await asAnon(db);
  assert.equal((await db.query('select points_connected() as c')).rows[0].c, false);
  await asOwner(db);
  await db.query("insert into point_rewards (reward_id, credits) values ('r1000', 1000)");
  await asAnon(db);
  assert.equal((await db.query('select points_connected() as c')).rows[0].c, true);
}));

test('two stakes at once cannot spend the same credits twice', () => withSetup(async ({ db, r }) => {
  // the balance check and the write happen under a per-user lock; here: sequential calls see the new balance
  await credit(db, 'twitch-Viewer1', 6000);
  await stake(db, U1, r, 100, 4000);
  await rejectsWith(stake(db, U1, r, 100, 4000), 'not_enough_credits');
}));

test('the minimum stake is 3000 by default and public', () => withSetup(async ({ db }) => {
  await asAnon(db);
  assert.equal(Number((await db.query('select min_stake from point_settings')).rows[0].min_stake), 3000);
}));

test('the admin changes the minimum stake; it applies to first stakes from then on', () => withSetup(async ({ db, r }) => {
  await credit(db, 'twitch-Viewer1', 5000);
  await credit(db, 'twitch-Viewer2', 5000);
  await stake(db, U1, r, 100, 3000);
  await asUser(db, ADMIN);
  await db.query('select set_min_stake(5000)');
  await asAnon(db);
  assert.equal(Number((await db.query('select min_stake from point_settings')).rows[0].min_stake), 5000);
  await rejectsWith(stake(db, U2, r, 200, 4000), 'stake_too_small');
  // an existing stake keeps raising by any amount
  await stake(db, U1, r, 100, 1);
  await asUser(db, ADMIN);
  await db.query('select set_min_stake(1000)');
  await stake(db, U2, r, 200, 1000);
}));

test('only the admin sets the minimum stake, to a sane value', () => withSetup(async ({ db }) => {
  await asUser(db, U1);
  await rejectsWith(db.query('select set_min_stake(1)'), 'not_admin');
  await assert.rejects(db.query('update point_settings set min_stake = 1'), /permission denied|row-level security/);
  await asAnon(db);
  await assert.rejects(db.query('select set_min_stake(1)'), /permission denied/);
  await asUser(db, ADMIN);
  await rejectsWith(db.query('select set_min_stake(0)'), 'bad_amount');
  await rejectsWith(db.query('select set_min_stake(null)'), 'bad_amount');
  await rejectsWith(db.query('select set_min_stake(1000001)'), 'bad_amount');
  await db.query('select set_min_stake(1)');
  await db.query('select set_min_stake(1000000)');
}));

test('re-running schema.sql keeps the minimum stake', () => withSetup(async ({ db }) => {
  const { readFileSync } = await import('node:fs');
  await asUser(db, ADMIN);
  await db.query('select set_min_stake(2500)');
  await asOwner(db);
  await db.exec(readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));
  assert.equal(Number((await db.query('select min_stake from point_settings')).rows[0].min_stake), 2500);
  assert.equal(Number((await db.query('select count(*) n from point_settings')).rows[0].n), 1);
}));

const U3 = '33333333-3333-3333-3333-333333333333';
async function removeGame(db, uuid, r, igdb) {
  await asUser(db, uuid);
  await db.query('select remove_game($1, $2)', [r, igdb]);
}

test('the author removes their game: every stake on it comes back, and it can be proposed again', () => withSetup(async ({ db, r }) => {
  await addUser(db, U3, 'Viewer3');
  await credit(db, 'twitch-Viewer1', 5000);
  await credit(db, 'twitch-Viewer2', 4000);
  await credit(db, 'twitch-Viewer3', 3000);
  await stake(db, U1, r, 100, 3000);
  await stake(db, U2, r, 100, 4000);
  await stake(db, U3, r, 200, 3000);
  await asAnon(db);
  assert.equal(Number((await db.query('select first_user_id = $1 as a from round_tally where igdb_id = 100', [U1])).rows[0].a), 1);
  await removeGame(db, U1, r, 100);
  assert.equal(await balance(db, U1), 5000);
  assert.equal(await balance(db, U2), 4000);
  assert.equal(await balance(db, U3), 0);
  await asAnon(db);
  assert.deepEqual((await db.query('select igdb_id from round_tally where round_id = $1', [r])).rows.map(x => Number(x.igdb_id)), [200]);
  // no ban: the game can be staked on again, by anyone
  await stake(db, U2, r, 100, 3000);
}));

test('only the author or the admin removes a game', () => withSetup(async ({ db, r }) => {
  await credit(db, 'twitch-Viewer1', 3000);
  await credit(db, 'twitch-Viewer2', 3000);
  await stake(db, U1, r, 100, 3000);
  await stake(db, U2, r, 100, 3000);
  // a supporter is not the author
  await rejectsWith(removeGame(db, U2, r, 100), 'not_allowed');
  await asAnon(db);
  await assert.rejects(db.query('select remove_game($1, 100)', [r]), /permission denied/);
  await asUser(db, U1);
  await rejectsWith(removeGame(db, U1, r, 300), 'game_not_found');
  await removeGame(db, ADMIN, r, 100);
  assert.equal(await balance(db, U1), 3000);
  assert.equal(await balance(db, U2), 3000);
}));

test('the author removes only while the round is open; the admin until it is done', () => withSetup(async ({ db, r }) => {
  await credit(db, 'twitch-Viewer1', 6000);
  await stake(db, U1, r, 100, 3000);
  await stake(db, U1, r, 100, 3000);
  await asOwner(db);
  await db.query("update rounds set status = 'closed' where id = $1", [r]);
  await rejectsWith(removeGame(db, U1, r, 100), 'round_not_open');
  await removeGame(db, ADMIN, r, 100);
  assert.equal(await balance(db, U1), 6000);
  await asOwner(db);
  await db.query("update rounds set status = 'done' where id = $1", [r]);
  await rejectsWith(removeGame(db, ADMIN, r, 100), 'round_done');
  await rejectsWith(removeGame(db, ADMIN, 999999, 100), 'round_not_found');
}));
