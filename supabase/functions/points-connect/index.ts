import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  bearerToken, callbackUrl, corsHeaders, ourSubscriptions, planRewards, REDEMPTION_TYPE, REWARDS, rewardBody, subscriptionBody,
  type TokenInfo, tokenProblem, twitchErrorCode, twitchUserId,
} from './lib.ts';

// Connects or disconnects the channel point rewards, for the admin only.
//   POST { action: 'connect' | 'disconnect', twitch_token }
// twitch_token is the admin's Twitch user token from a sign-in that granted channel:read/manage:redemptions. It is used
// for this request only and never stored. Connect: makes the four rewards (or reuses the ones this app made before),
// stores them in point_rewards, subscribes the twitch-eventsub webhook, then switches the rewards on. Disconnect:
// switches the rewards off, forgets them and removes this project's subscription.
// Deploy with JWT verification OFF (--no-verify-jwt), like igdb-search: the function checks the caller itself.

const CLIENT_ID = Deno.env.get('TWITCH_CLIENT_ID') ?? '';
const CLIENT_SECRET = Deno.env.get('TWITCH_CLIENT_SECRET') ?? '';
const EVENTSUB_SECRET = Deno.env.get('TWITCH_EVENTSUB_SECRET') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const HELIX = 'https://api.twitch.tv/helix';

const admin = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// A failed step: the short code goes back to the site
class Failure extends Error {}

async function helix(token: string, method: string, path: string, body?: unknown): Promise<any> {
  const res = await fetch(`${HELIX}${path}`, {
    method,
    headers: {
      'Client-Id': CLIENT_ID,
      'Authorization': `Bearer ${token}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    console.error(`helix ${method} ${path.split('?')[0]}: ${res.status}`, json?.message);
    throw new Failure(twitchErrorCode(res.status, json));
  }
  return json;
}

async function validate(token: string): Promise<TokenInfo | null> {
  const res = await fetch('https://id.twitch.tv/oauth2/validate', { headers: { Authorization: `OAuth ${token}` } });
  return res.ok ? await res.json() : null;
}

// App token (client credentials): EventSub webhooks are managed with it, not with the user token
async function appToken(): Promise<string> {
  const params = new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: 'client_credentials' });
  const res = await fetch(`https://id.twitch.tv/oauth2/token?${params}`, { method: 'POST' });
  if (!res.ok) throw new Failure('twitch_failed');
  return (await res.json()).access_token;
}

async function manageableRewards(token: string, broadcaster: string): Promise<any[]> {
  const json = await helix(token, 'GET', `/channel_points/custom_rewards?broadcaster_id=${broadcaster}&only_manageable_rewards=true`);
  return json?.data ?? [];
}

async function setEnabled(token: string, broadcaster: string, id: string, enabled: boolean): Promise<void> {
  await helix(token, 'PATCH', `/channel_points/custom_rewards?broadcaster_id=${broadcaster}&id=${encodeURIComponent(id)}`,
    { is_enabled: enabled });
}

async function subscriptions(app: string, broadcaster: string): Promise<any[]> {
  const json = await helix(app, 'GET', `/eventsub/subscriptions?type=${REDEMPTION_TYPE}`);
  return ourSubscriptions(json?.data ?? [], callbackUrl(SUPABASE_URL), broadcaster);
}

async function unsubscribe(app: string, id: string): Promise<void> {
  await helix(app, 'DELETE', `/eventsub/subscriptions?id=${encodeURIComponent(id)}`);
}

async function connect(token: string, broadcaster: string): Promise<void> {
  if (!EVENTSUB_SECRET) throw new Failure('eventsub_secret_missing');
  const plan = planRewards(await manageableRewards(token, broadcaster));
  const rewards = [...plan.use];
  for (const r of plan.use) {
    if (!r.outdated) continue;
    const reward = REWARDS.find((x) => x.credits === r.credits)!;
    await helix(token, 'PATCH', `/channel_points/custom_rewards?broadcaster_id=${broadcaster}&id=${encodeURIComponent(r.id)}`,
      { title: reward.title, prompt: reward.prompt });
  }
  for (const r of plan.create) {
    const json = await helix(token, 'POST', `/channel_points/custom_rewards?broadcaster_id=${broadcaster}`, rewardBody(r));
    rewards.push({ id: json.data[0].id, credits: r.credits, enabled: false, outdated: false });
  }
  const { error } = await admin.from('point_rewards')
    .upsert(rewards.map((r) => ({ reward_id: r.id, credits: r.credits })), { onConflict: 'reward_id' });
  if (error) throw new Failure('db_failed');

  // keep a working subscription; replace a failed or revoked one
  const app = await appToken();
  const subs = await subscriptions(app, broadcaster);
  const working = subs.find((s) => s.status === 'enabled' || s.status === 'webhook_callback_verification_pending');
  for (const s of subs) if (s !== working) await unsubscribe(app, s.id);
  if (!working) {
    await helix(app, 'POST', '/eventsub/subscriptions', subscriptionBody(broadcaster, callbackUrl(SUPABASE_URL), EVENTSUB_SECRET));
  }

  for (const r of rewards) if (!r.enabled) await setEnabled(token, broadcaster, r.id, true);
}

async function disconnect(token: string, broadcaster: string): Promise<void> {
  const plan = planRewards(await manageableRewards(token, broadcaster));
  for (const r of plan.use) if (r.enabled) await setEnabled(token, broadcaster, r.id, false);
  if (plan.use.length) {
    const { error } = await admin.from('point_rewards').delete().in('reward_id', plan.use.map((r) => r.id));
    if (error) throw new Failure('db_failed');
  }
  const app = await appToken();
  for (const s of await subscriptions(app, broadcaster)) await unsubscribe(app, s.id);
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get('origin'));
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  // the caller: a signed-in admin
  const token = bearerToken(req.headers.get('authorization'));
  if (!token) return json({ error: 'unauthorized' }, 401);
  const { data: auth, error: authError } = await admin.auth.getUser(token).catch(() => ({ data: null, error: true }));
  const user = auth?.user;
  if (authError || !user) return json({ error: 'unauthorized' }, 401);
  const { data: adminRow } = await admin.from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
  if (!adminRow) return json({ error: 'not_admin' }, 403);

  let body: any = null;
  try {
    body = await req.json();
  } catch (_) { /* checked below */ }
  const action = body?.action;
  const twitchToken = typeof body?.twitch_token === 'string' ? body.twitch_token : '';
  if (action !== 'connect' && action !== 'disconnect') return json({ error: 'bad_request' }, 400);

  const broadcaster = twitchUserId(user);
  const problem = tokenProblem(twitchToken ? await validate(twitchToken) : null, CLIENT_ID, broadcaster);
  if (problem) return json({ error: problem }, 400);

  try {
    if (action === 'connect') await connect(twitchToken, broadcaster!);
    else await disconnect(twitchToken, broadcaster!);
    return json({ connected: action === 'connect' });
  } catch (e) {
    if (e instanceof Failure) return json({ error: e.message }, 502);
    console.error('points-connect failed', e);
    return json({ error: 'twitch_failed' }, 502);
  }
});
