// Pure helpers for the twitch-eventsub function (no Deno APIs, so node --test can import them).
// Twitch signs every EventSub webhook message:
//   Twitch-Eventsub-Message-Signature = "sha256=" + hex(HMAC-SHA256(secret, message id + timestamp + raw body))

export const REDEMPTION_TYPE = 'channel.channel_points_custom_reward_redemption.add';

// Twitch says to drop messages older than 10 minutes (replays).
const MAX_AGE_MS = 10 * 60 * 1000;

export async function signMessage(secret: string, id: string, timestamp: string, body: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(id + timestamp + body)));
  return 'sha256=' + Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function verifySignature(
  secret: string, id: string, timestamp: string, body: string, signature: string,
): Promise<boolean> {
  if (!secret || !signature) return false;
  const expected = await signMessage(secret, id, timestamp, body);
  if (signature.length !== expected.length) return false;
  // constant time: compare every character
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

export function isFresh(timestamp: string, now: number): boolean {
  const t = Date.parse(timestamp);
  return Number.isFinite(t) && Math.abs(now - t) <= MAX_AGE_MS;
}

export interface RewardRow { reward_id: string; credits: number }

export interface CreditRow {
  redemption_id: string;
  twitch_user_id: string;
  twitch_login: string | null;
  reward_id: string;
  credits: number;
  redeemed_at: string;
}

// A redemption of one of our rewards -> the credits row; anything else -> null. The credits come from our own
// rewards table, not from the event. Our rewards skip the request queue, so their redemptions arrive fulfilled.
export function redemptionRow(event: any, rewards: RewardRow[], now: () => string = () => new Date().toISOString()): CreditRow | null {
  if (!event || typeof event.id !== 'string' || !event.id) return null;
  if (typeof event.user_id !== 'string' || !event.user_id) return null;
  if (event.status !== 'fulfilled') return null;
  const reward = rewards.find((r) => r.reward_id === event.reward?.id);
  if (!reward) return null;
  return {
    redemption_id: event.id,
    twitch_user_id: event.user_id,
    twitch_login: typeof event.user_login === 'string' ? event.user_login : null,
    reward_id: reward.reward_id,
    credits: reward.credits,
    redeemed_at: typeof event.redeemed_at === 'string' && event.redeemed_at ? event.redeemed_at : now(),
  };
}
