import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb, asUser, asAnon, asOwner, addUser, addGame } from './db-helpers.mjs';

const ADMIN = '00000000-0000-0000-0000-00000000000a';
const U1 = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';
const U3 = '33333333-3333-3333-3333-333333333333';

// Fresh db: an admin, three viewers, three games, no rounds.
async function setup() {
  const db = await makeDb();
  await addUser(db, ADMIN, 'Streamer');
  await addUser(db, U1, 'Viewer1');
  await addUser(db, U2, 'Viewer2');
  await addUser(db, U3, 'Viewer3');
  await addGame(db, 100, 'Game A');
  await addGame(db, 200, 'Game B');
  await addGame(db, 300, 'Game C');
  await asOwner(db);
  await db.query('insert into admins (user_id) values ($1)', [ADMIN]);
  return { db };
}

async function withSetup(fn) {
  const ctx = await setup();
  try { await fn(ctx); } finally { await ctx.db.close(); }
}

// Open a round as the admin; returns its id (number).
async function openRound(db, title = 'R') {
  await asUser(db, ADMIN);
  const { rows } = await db.query('select * from open_round($1)', [title]);
  return Number(rows[0].id);
}

let redemption = 0;
// A 3000-credit stake: gives the viewer the credits first (as a redemption would).
async function vote(db, uuid, roundId, igdbId) {
  await asOwner(db);
  await db.query(
    `insert into point_credits (redemption_id, twitch_user_id, credits, redeemed_at)
     select $1, provider_id, 3000, now() from auth.identities where user_id = $2 and provider = 'twitch'`,
    [`red-${++redemption}`, uuid]);
  await asUser(db, uuid);
  await db.query('select place_stake($1, $2, 3000)', [roundId, igdbId]);
}

async function round(db, roundId) {
  await asOwner(db);
  return (await db.query('select * from rounds where id = $1', [roundId])).rows[0];
}

const rejectsWith = (p, code) => assert.rejects(p, (e) => { assert.equal(e.message, code); return true; });

test('non-admin cannot open/close/reject/set winner', () => withSetup(async ({ db }) => {
  const r = await openRound(db);
  await asUser(db, U1);
  await rejectsWith(db.query('select open_round($1)', ['X']), 'not_admin');
  await rejectsWith(db.query('select close_round($1)', [r]), 'not_admin');
  await rejectsWith(db.query('select reopen_round($1)', [r]), 'not_admin');
  await rejectsWith(db.query('select reject_game($1, 100)', [r]), 'not_admin');
  await rejectsWith(db.query('select set_round_winner($1, 100)', [r]), 'not_admin');
  // anon has no execute grant at all
  await asAnon(db);
  await assert.rejects(db.query('select open_round($1)', ['X']), /permission denied/);
  await assert.rejects(db.query('select close_round($1)', [r]), /permission denied/);
  assert.equal((await round(db, r)).status, 'open');
}));

test('admin opens, closes, reopens round', () => withSetup(async ({ db }) => {
  await asUser(db, ADMIN);
  const { rows } = await db.query('select * from open_round($1)', ['Декабрь']);
  const r = Number(rows[0].id);
  assert.equal(rows[0].title, 'Декабрь');
  assert.equal(rows[0].status, 'open');
  assert.equal(rows[0].created_by, ADMIN);

  await db.query('select close_round($1)', [r]);
  let row = await round(db, r);
  assert.equal(row.status, 'closed');
  assert.ok(row.closed_at);

  await asUser(db, ADMIN);
  await rejectsWith(db.query('select close_round($1)', [r]), 'round_not_open');
  await db.query('select reopen_round($1)', [r]);
  row = await round(db, r);
  assert.equal(row.status, 'open');
  assert.equal(row.closed_at, null);

  await asUser(db, ADMIN);
  await rejectsWith(db.query('select reopen_round($1)', [r]), 'round_not_closed');
}));

test('open_round while one open raises round_already_open', () => withSetup(async ({ db }) => {
  const r1 = await openRound(db, 'R1');
  await rejectsWith(db.query('select open_round($1)', ['R2']), 'round_already_open');
  // reopening a closed round while another is open is also refused
  await db.query('select close_round($1)', [r1]);
  await openRound(db, 'R2');
  await rejectsWith(db.query('select reopen_round($1)', [r1]), 'round_already_open');
}));

test('reject_game removes votes and frees the voter', () => withSetup(async ({ db }) => {
  const r = await openRound(db);
  await vote(db, U1, r, 100);
  await vote(db, U2, r, 100);
  await vote(db, U3, r, 200);
  await asUser(db, ADMIN);
  await db.query('select reject_game($1, 100)', [r]);
  await asOwner(db);
  const { rows } = await db.query('select user_id, igdb_id from votes where round_id = $1', [r]);
  assert.deepEqual(rows.map((x) => Number(x.igdb_id)), [200]);
  const rej = await db.query('select rejected_by from round_rejections where round_id = $1 and igdb_id = 100', [r]);
  assert.equal(rej.rows[0].rejected_by, ADMIN);
  // freed voter can vote again, for another game
  await vote(db, U1, r, 300);
  // rejecting twice is harmless
  await asUser(db, ADMIN);
  await db.query('select reject_game($1, 100)', [r]);
}));

test('rejected game cannot be voted in same round', () => withSetup(async ({ db }) => {
  const r = await openRound(db);
  await db.query('select reject_game($1, 100)', [r]);
  await assert.rejects(vote(db, U1, r, 100), (e) => e.message === 'game_rejected');
}));

test('rejected game allowed in next round', () => withSetup(async ({ db }) => {
  const r1 = await openRound(db, 'R1');
  await db.query('select reject_game($1, 100)', [r1]);
  await db.query('select close_round($1)', [r1]);
  const r2 = await openRound(db, 'R2');
  await vote(db, U1, r2, 100);
}));

test('set_round_winner requires closed round', () => withSetup(async ({ db }) => {
  const r = await openRound(db);
  await vote(db, U1, r, 100);
  await asUser(db, ADMIN);
  await rejectsWith(db.query('select set_round_winner($1, 100)', [r]), 'round_not_closed');
  assert.equal((await round(db, r)).status, 'open');
}));

test('set_round_winner rejects game without votes', () => withSetup(async ({ db }) => {
  const r = await openRound(db);
  await vote(db, U1, r, 100);
  await asUser(db, ADMIN);
  await db.query('select close_round($1)', [r]);
  await rejectsWith(db.query('select set_round_winner($1, 200)', [r]), 'no_votes_for_game');
  await rejectsWith(db.query('select set_round_winner($1, 999)', [r]), 'no_votes_for_game');
  assert.equal((await round(db, r)).status, 'closed');
}));

test('set_round_winner marks done, reopen then fails', () => withSetup(async ({ db }) => {
  const r = await openRound(db);
  await vote(db, U1, r, 100);
  await asUser(db, ADMIN);
  await db.query('select close_round($1)', [r]);
  await db.query('select set_round_winner($1, 100)', [r]);
  const row = await round(db, r);
  assert.equal(row.status, 'done');
  assert.equal(Number(row.winner_igdb_id), 100);
  assert.ok(row.spun_at);
  await asUser(db, ADMIN);
  await rejectsWith(db.query('select reopen_round($1)', [r]), 'round_done');
  await rejectsWith(db.query('select set_round_winner($1, 100)', [r]), 'round_done');
  await rejectsWith(db.query('select reject_game($1, 100)', [r]), 'round_done');
  await rejectsWith(db.query('select close_round($1)', [r]), 'round_not_open');
}));

test('round_tally counts votes and names first voter', () => withSetup(async ({ db }) => {
  const r = await openRound(db);
  await asOwner(db);
  const ins = `insert into votes (round_id, user_id, igdb_id, created_at) values ($1, $2, $3, $4)`;
  await db.query(ins, [r, U2, 100, '2026-12-01T10:05:00Z']);
  await db.query(ins, [r, U1, 100, '2026-12-01T10:00:00Z']);
  await db.query(ins, [r, U3, 100, '2026-12-01T10:10:00Z']);
  await db.query(ins, [r, ADMIN, 200, '2026-12-01T09:00:00Z']);
  await db.query("update games set cover_url = 'a.jpg', release_year = 2020, platforms = '{PC}' where igdb_id = 100");

  await asAnon(db);
  const { rows } = await db.query(
    'select * from round_tally where round_id = $1 order by vote_count desc', [r]);
  assert.equal(rows.length, 2);
  const a = rows[0];
  assert.equal(Number(a.round_id), r);
  assert.equal(Number(a.igdb_id), 100);
  assert.equal(a.name, 'Game A');
  assert.equal(a.cover_url, 'a.jpg');
  assert.equal(a.release_year, 2020);
  assert.deepEqual(a.platforms, ['PC']);
  assert.equal(Number(a.vote_count), 3);
  assert.equal(a.first_name, 'Viewer1');
  assert.equal(a.first_avatar, 'https://cdn.test/Viewer1.png');
  assert.equal(new Date(a.first_at).toISOString(), '2026-12-01T10:00:00.000Z');
  assert.equal(Number(rows[1].igdb_id), 200);
  assert.equal(Number(rows[1].vote_count), 1);
  assert.equal(rows[1].first_name, 'Streamer');
}));

test('re-running schema.sql backfills missing profiles from twitch identities', () => withSetup(async ({ db }) => {
  await asOwner(db);
  await db.query('delete from profiles where id = $1', [U1]);
  await db.exec(readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));
  const { rows } = await db.query('select twitch_name, avatar_url from profiles where id = $1', [U1]);
  assert.deepEqual(rows[0], { twitch_name: 'Viewer1', avatar_url: 'https://cdn.test/Viewer1.png' });
}));
