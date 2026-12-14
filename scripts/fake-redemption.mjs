// DEV ONLY: sends the twitch-eventsub function of the dev project a redemption event signed the way Twitch signs it,
// so credits can be tried without spending channel points. Refuses the live project.
//   $env:TWITCH_EVENTSUB_SECRET = '<the dev secret>'
//   node scripts/fake-redemption.mjs --reward <reward id> --user <twitch user id> [--login <twitch login>]
//   node scripts/fake-redemption.mjs --verify      the subscription check: prints the echoed challenge
// The reward id must be in point_rewards of the dev project; the Twitch user id is auth.identities.provider_id.
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { REDEMPTION_TYPE, signMessage } from '../supabase/functions/twitch-eventsub/lib.ts';

const { environment: dev } = await import('../src/environments/environment.development.ts');
const { environment: live } = await import('../src/environments/environment.ts');

const { values: args } = parseArgs({
  options: {
    reward: { type: 'string' },
    user: { type: 'string' },
    login: { type: 'string' },
    verify: { type: 'boolean', default: false },
  },
});

const fail = (msg) => { console.error(msg); process.exit(1); };

const url = `${dev.supabase.url}/functions/v1/twitch-eventsub`;
if (dev.supabase.url === live.supabase.url) fail('The dev environment points at the live project: refusing.');
const secret = process.env.TWITCH_EVENTSUB_SECRET;
if (!secret) fail('Set TWITCH_EVENTSUB_SECRET to the secret of the dev project.');
if (!args.verify && (!args.reward || !args.user)) fail('Usage: --reward <reward id> --user <twitch user id> [--login <login>], or --verify');

const subscription = {
  id: randomUUID(),
  status: args.verify ? 'webhook_callback_verification_pending' : 'enabled',
  type: REDEMPTION_TYPE,
  version: '1',
  condition: { broadcaster_user_id: 'dev', reward_id: '' },
  transport: { method: 'webhook', callback: url },
  created_at: new Date().toISOString(),
  cost: 0,
};
const login = args.login ?? `viewer${args.user}`;
const message = args.verify
  ? { challenge: randomUUID(), subscription }
  : {
      subscription,
      event: {
        id: randomUUID(),
        broadcaster_user_id: 'dev',
        broadcaster_user_login: 'dev',
        broadcaster_user_name: 'dev',
        user_id: args.user,
        user_login: login,
        user_name: login,
        user_input: '',
        status: 'fulfilled',
        reward: { id: args.reward, title: 'fake', cost: 0, prompt: '' },
        redeemed_at: new Date().toISOString(),
      },
    };

const body = JSON.stringify(message);
const id = randomUUID();
const timestamp = new Date().toISOString();
const res = await fetch(url, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Twitch-Eventsub-Message-Id': id,
    'Twitch-Eventsub-Message-Timestamp': timestamp,
    'Twitch-Eventsub-Message-Signature': await signMessage(secret, id, timestamp, body),
    'Twitch-Eventsub-Message-Type': args.verify ? 'webhook_callback_verification' : 'notification',
    'Twitch-Eventsub-Subscription-Type': REDEMPTION_TYPE,
    'Twitch-Eventsub-Subscription-Version': '1',
  },
  body,
  signal: AbortSignal.timeout(15000),
});
const text = await res.text();
console.log(`HTTP ${res.status}${text ? `: ${text}` : ''}`);
if (args.verify && text !== message.challenge) fail('The challenge did not come back.');
if (!res.ok) process.exit(1);
