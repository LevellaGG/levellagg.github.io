import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  isFresh, redemptionRow, signMessage, verifySignature, REDEMPTION_TYPE,
} from '../supabase/functions/twitch-eventsub/lib.ts';

const SECRET = 's3cre77890ab';
const ID = 'e76c6bd4-55c9-4987-8304-da1588d8988b';
const TS = '2026-12-14T12:00:00.000Z';
const BODY = '{"subscription":{"type":"channel.channel_points_custom_reward_redemption.add"},"event":{}}';
// Twitch's recipe: HMAC-SHA256(secret, message id + timestamp + raw body), hex, prefixed with "sha256="
const twitchSig = (secret, id, ts, body) => 'sha256=' + createHmac('sha256', secret).update(id + ts + body).digest('hex');

test('a signature made the way Twitch makes it passes', async () => {
  assert.equal(await verifySignature(SECRET, ID, TS, BODY, twitchSig(SECRET, ID, TS, BODY)), true);
});

test('signMessage matches Twitch\'s recipe', async () => {
  assert.equal(await signMessage(SECRET, ID, TS, BODY), twitchSig(SECRET, ID, TS, BODY));
});

test('a changed body, id, timestamp or secret fails', async () => {
  const sig = twitchSig(SECRET, ID, TS, BODY);
  assert.equal(await verifySignature(SECRET, ID, TS, BODY.replace('{}', '{"x":1}'), sig), false);
  assert.equal(await verifySignature(SECRET, 'other', TS, BODY, sig), false);
  assert.equal(await verifySignature(SECRET, ID, '2026-12-14T12:00:01.000Z', BODY, sig), false);
  assert.equal(await verifySignature('another-secret', ID, TS, BODY, sig), false);
});

test('a missing or malformed signature fails', async () => {
  for (const sig of ['', 'sha256=', 'sha256=zz', twitchSig(SECRET, ID, TS, BODY).slice(7), 'md5=abc']) {
    assert.equal(await verifySignature(SECRET, ID, TS, BODY, sig), false, sig);
  }
  assert.equal(await verifySignature('', ID, TS, BODY, twitchSig('', ID, TS, BODY)), false, 'no secret configured');
});

test('messages older than 10 minutes (or from the future) are stale', () => {
  const now = Date.parse(TS);
  assert.equal(isFresh(TS, now), true);
  assert.equal(isFresh('2026-12-14T11:51:00.000Z', now), true);
  assert.equal(isFresh('2026-12-14T11:49:59.000Z', now), false);
  assert.equal(isFresh('2026-12-14T12:11:00.000Z', now), false);
  assert.equal(isFresh('not a date', now), false);
  assert.equal(isFresh('', now), false);
});

const REWARDS = [{ reward_id: 'rw-1000', credits: 1000 }, { reward_id: 'rw-5000', credits: 5000 }];
const event = (over = {}) => ({
  id: 'red-1',
  broadcaster_user_id: '1337',
  user_id: '9001',
  user_login: 'viewer',
  user_name: 'Viewer',
  user_input: '',
  status: 'fulfilled',
  reward: { id: 'rw-5000', title: 'Кредиты для колеса +5000', cost: 5000, prompt: '' },
  redeemed_at: '2026-12-14T12:00:00.123Z',
  ...over,
});

test('a redemption of one of our rewards becomes a credits row with the credits we stored', () => {
  assert.deepEqual(redemptionRow(event(), REWARDS), {
    redemption_id: 'red-1',
    twitch_user_id: '9001',
    twitch_login: 'viewer',
    reward_id: 'rw-5000',
    credits: 5000,
    redeemed_at: '2026-12-14T12:00:00.123Z',
  });
  // the cost in the event does not matter: the stored credits do
  assert.equal(redemptionRow(event({ reward: { id: 'rw-1000', cost: 999999 } }), REWARDS).credits, 1000);
});

test('other rewards, cancelled or queued redemptions and broken events give nothing', () => {
  assert.equal(redemptionRow(event({ reward: { id: 'other', cost: 5000 } }), REWARDS), null);
  assert.equal(redemptionRow(event({ status: 'canceled' }), REWARDS), null);
  assert.equal(redemptionRow(event({ status: 'unfulfilled' }), REWARDS), null);
  assert.equal(redemptionRow(event({ id: '' }), REWARDS), null);
  assert.equal(redemptionRow(event({ user_id: undefined }), REWARDS), null);
  assert.equal(redemptionRow(event({ reward: undefined }), REWARDS), null);
  assert.equal(redemptionRow(null, REWARDS), null);
  assert.equal(redemptionRow(event(), []), null);
});

test('a missing redeemed_at falls back to now', () => {
  const row = redemptionRow(event({ redeemed_at: undefined }), REWARDS, () => '2026-12-14T13:00:00.000Z');
  assert.equal(row.redeemed_at, '2026-12-14T13:00:00.000Z');
});

test('the subscription type is the redemption one', () => {
  assert.equal(REDEMPTION_TYPE, 'channel.channel_points_custom_reward_redemption.add');
});
