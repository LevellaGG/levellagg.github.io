// Pure helpers for the points-connect function (no Deno APIs, so node --test can import them).
// Kept in this folder (not shared with other functions) so the function deploys from the dashboard editor as is.

export const REDEMPTION_TYPE = 'channel.channel_points_custom_reward_redemption.add';

// The Twitch scopes the admin grants when connecting: list and create/update the channel's rewards.
export const SCOPES = ['channel:read:redemptions', 'channel:manage:redemptions'];

export interface Reward { credits: number; title: string; prompt: string }

// One reward per stake size; a redemption gives as many credits (shown on the site as «бибки») as it costs.
// Titles must be unique on the channel.
export const REWARDS: Reward[] = [1000, 3000, 5000, 10000].map((credits) => ({
  credits,
  title: `Бибки для колеса +${credits}`,
  prompt: 'Бибки на levellagg.github.io (вкладка «Выбор игры»): поставь их на игру для колеса',
}));

export function rewardBody(r: Reward) {
  return {
    title: r.title,
    cost: r.credits,
    prompt: r.prompt,
    // switched on at the end of connecting, once the webhook is subscribed: no redemption gets lost
    is_enabled: false,
    is_user_input_required: false,
    // fulfilled at once: nothing to approve or refund
    should_redemptions_skip_request_queue: true,
  };
}

export interface TwitchReward { id: string; cost: number; is_enabled: boolean; title?: string; prompt?: string }

export interface UsedReward { id: string; credits: number; enabled: boolean; outdated: boolean }

// Rewards our app already made on the channel (Twitch lists only those as manageable) are reused by cost, and
// renamed if their title or prompt is an old one; the missing sizes are created.
export function planRewards(existing: TwitchReward[]): { use: UsedReward[]; create: Reward[] } {
  const use: UsedReward[] = [];
  const create: Reward[] = [];
  for (const r of REWARDS) {
    const found = existing.find((e) => e.cost === r.credits);
    if (found) {
      use.push({ id: found.id, credits: r.credits, enabled: found.is_enabled, outdated: found.title !== r.title || found.prompt !== r.prompt });
    } else {
      create.push(r);
    }
  }
  return { use, create };
}

// What https://id.twitch.tv/oauth2/validate says about a user token (null: invalid or expired)
export interface TokenInfo { client_id?: string; user_id?: string; scopes?: string[] }

export function tokenProblem(info: TokenInfo | null, clientId: string, adminTwitchId: string | null): string | null {
  if (!info) return 'twitch_token_invalid';
  // rewards belong to the app that made them, and the webhook is subscribed with this app's own token
  if (!clientId || info.client_id !== clientId) return 'twitch_app_mismatch';
  if (!adminTwitchId || info.user_id !== adminTwitchId) return 'twitch_account_mismatch';
  if (!SCOPES.every((s) => info.scopes?.includes(s))) return 'twitch_scope_missing';
  return null;
}

// The Twitch user id of a Supabase user (its twitch identity)
export function twitchUserId(user: any): string | null {
  const identity = user?.identities?.find((i: any) => i?.provider === 'twitch');
  const data = identity?.identity_data ?? {};
  const id = data.provider_id ?? data.sub;
  return typeof id === 'string' && id ? id : null;
}

export function callbackUrl(supabaseUrl: string): string {
  return `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/twitch-eventsub`;
}

export function subscriptionBody(broadcasterId: string, callback: string, secret: string) {
  return {
    type: REDEMPTION_TYPE,
    version: '1',
    condition: { broadcaster_user_id: broadcasterId },
    transport: { method: 'webhook', callback, secret },
  };
}

// This project's redemption subscriptions for the channel. The dev and the live project subscribe with their own
// callbacks, so each one only touches its own.
export function ourSubscriptions(list: any[], callback: string, broadcasterId: string): any[] {
  return list.filter((s) =>
    s?.type === REDEMPTION_TYPE &&
    s?.condition?.broadcaster_user_id === broadcasterId &&
    s?.transport?.callback === callback);
}

export function twitchErrorCode(status: number, body: any): string {
  const message = String(body?.message ?? '');
  if (status === 400 && message.includes('DUPLICATE')) return 'reward_title_taken';
  if (status === 401) return 'twitch_token_invalid';
  if (status === 403) return 'twitch_forbidden';
  return 'twitch_failed';
}

// "Bearer <token>" -> token; anything else -> null.
export function bearerToken(header: string | null): string | null {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header ?? '');
  return m ? m[1] : null;
}

const ALLOWED_ORIGINS = [
  'https://levellagg.github.io',
  'http://localhost:8000',
  'http://127.0.0.1:8000',
];

export function corsHeaders(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}
