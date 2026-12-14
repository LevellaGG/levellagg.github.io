import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REWARDS, SCOPES, bearerToken, callbackUrl, ourSubscriptions, planRewards, rewardBody, subscriptionBody,
  tokenProblem, twitchErrorCode, twitchUserId,
} from '../supabase/functions/points-connect/lib.ts';

test('four rewards: 1000, 3000, 5000 and 10000 credits, titles fit Twitch\'s 45 characters', () => {
  assert.deepEqual(REWARDS.map((r) => r.credits), [1000, 3000, 5000, 10000]);
  for (const r of REWARDS) {
    assert.ok(r.title.length <= 45, r.title);
    assert.ok(r.prompt.length <= 200);
    assert.match(r.title, new RegExp(`\\+${r.credits}$`));
    assert.match(r.title, /^Бибки для колеса/);
  }
  assert.equal(new Set(REWARDS.map((r) => r.title)).size, 4);
});

test('a new reward costs its credits, starts off (switched on once the webhook is subscribed), asks nothing and skips the request queue', () => {
  assert.deepEqual(rewardBody(REWARDS[2]), {
    title: REWARDS[2].title,
    cost: 5000,
    prompt: REWARDS[2].prompt,
    is_enabled: false,
    is_user_input_required: false,
    should_redemptions_skip_request_queue: true,
  });
});

test('existing rewards of our app are reused by cost; only the missing ones are created', () => {
  const now = (credits) => REWARDS.find((r) => r.credits === credits);
  const plan = planRewards([
    { id: 'a', cost: 3000, is_enabled: false, title: now(3000).title, prompt: now(3000).prompt },
    { id: 'b', cost: 1000, is_enabled: true, title: 'Кредиты для колеса +1000', prompt: 'old' },
    { id: 'c', cost: 1000, is_enabled: true }, // a second one of the same cost: ignored
    { id: 'd', cost: 777, is_enabled: true },  // not one of ours
  ]);
  // a reward with an old title or prompt is renamed
  assert.deepEqual(plan.use, [
    { id: 'b', credits: 1000, enabled: true, outdated: true },
    { id: 'a', credits: 3000, enabled: false, outdated: false },
  ]);
  assert.deepEqual(plan.create.map((r) => r.credits), [5000, 10000]);
  assert.deepEqual(planRewards([]).create.map((r) => r.credits), [1000, 3000, 5000, 10000]);
});

test('the token must come from our app, belong to the admin\'s Twitch account and carry both scopes', () => {
  const ok = { client_id: 'app', user_id: '42', scopes: [...SCOPES, 'user:read:email'] };
  assert.equal(tokenProblem(ok, 'app', '42'), null);
  assert.equal(tokenProblem(null, 'app', '42'), 'twitch_token_invalid');
  assert.equal(tokenProblem({ ...ok, client_id: 'other' }, 'app', '42'), 'twitch_app_mismatch');
  assert.equal(tokenProblem(ok, '', '42'), 'twitch_app_mismatch');
  assert.equal(tokenProblem({ ...ok, user_id: '43' }, 'app', '42'), 'twitch_account_mismatch');
  assert.equal(tokenProblem(ok, 'app', null), 'twitch_account_mismatch');
  assert.equal(tokenProblem({ ...ok, scopes: ['channel:read:redemptions'] }, 'app', '42'), 'twitch_scope_missing');
  assert.equal(tokenProblem({ ...ok, scopes: undefined }, 'app', '42'), 'twitch_scope_missing');
});

test('the Twitch id of a Supabase user comes from its twitch identity', () => {
  const user = { identities: [
    { provider: 'email', identity_data: { sub: 'x' } },
    { provider: 'twitch', identity_data: { sub: '1346711823', provider_id: '1346711823' } },
  ] };
  assert.equal(twitchUserId(user), '1346711823');
  assert.equal(twitchUserId({ identities: [{ provider: 'twitch', identity_data: { sub: '7' } }] }), '7');
  assert.equal(twitchUserId({ identities: [] }), null);
  assert.equal(twitchUserId(null), null);
});

test('the webhook callback is the twitch-eventsub function of the same project', () => {
  assert.equal(callbackUrl('https://abc.supabase.co'), 'https://abc.supabase.co/functions/v1/twitch-eventsub');
  assert.equal(callbackUrl('https://abc.supabase.co/'), 'https://abc.supabase.co/functions/v1/twitch-eventsub');
});

test('the subscription: redemptions of the channel, to our callback, with our secret', () => {
  assert.deepEqual(subscriptionBody('42', 'https://x/cb', 'sec'), {
    type: 'channel.channel_points_custom_reward_redemption.add',
    version: '1',
    condition: { broadcaster_user_id: '42' },
    transport: { method: 'webhook', callback: 'https://x/cb', secret: 'sec' },
  });
});

test('our subscriptions: redemption type, this channel, this callback (the other project keeps its own)', () => {
  const sub = (id, over = {}) => ({
    id, status: 'enabled', type: 'channel.channel_points_custom_reward_redemption.add',
    condition: { broadcaster_user_id: '42' }, transport: { method: 'webhook', callback: 'https://x/cb' }, ...over,
  });
  const list = [
    sub('mine'),
    sub('broken', { status: 'webhook_callback_verification_failed' }),
    sub('other-project', { transport: { method: 'webhook', callback: 'https://y/cb' } }),
    sub('other-channel', { condition: { broadcaster_user_id: '7' } }),
    sub('other-type', { type: 'channel.follow' }),
  ];
  assert.deepEqual(ourSubscriptions(list, 'https://x/cb', '42').map((s) => s.id), ['mine', 'broken']);
});

test('Twitch errors become short codes', () => {
  assert.equal(twitchErrorCode(400, { message: 'CREATE_CUSTOM_REWARD_DUPLICATE_REWARD' }), 'reward_title_taken');
  assert.equal(twitchErrorCode(403, { message: 'The broadcaster must have partner or affiliate status.' }), 'twitch_forbidden');
  assert.equal(twitchErrorCode(401, {}), 'twitch_token_invalid');
  assert.equal(twitchErrorCode(500, null), 'twitch_failed');
});

test('bearer tokens', () => {
  assert.equal(bearerToken('Bearer abc'), 'abc');
  assert.equal(bearerToken('bearer abc '), 'abc');
  assert.equal(bearerToken('Basic abc'), null);
  assert.equal(bearerToken(null), null);
});
