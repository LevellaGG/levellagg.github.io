import { createClient } from 'npm:@supabase/supabase-js@2';
import { bearerToken, buildQuery, cacheKey, cleanQuery, corsHeaders, makeTtlCache, mapGames } from './lib.ts';

// Deploy with JWT verification OFF (--no-verify-jwt): the gateway check can reject
// requests made with the new sb_publishable_ keys, so this function verifies the
// caller's session itself (see docs/DEV_SETUP.md).

let cachedToken: { value: string; expiresAt: number } | null = null;

async function getToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) return cachedToken.value;
  const params = new URLSearchParams({
    client_id: Deno.env.get('TWITCH_CLIENT_ID') ?? '',
    client_secret: Deno.env.get('TWITCH_CLIENT_SECRET') ?? '',
    grant_type: 'client_credentials',
  });
  const res = await fetch(`https://id.twitch.tv/oauth2/token?${params}`, { method: 'POST' });
  if (!res.ok) throw new Error(`twitch token ${res.status}`);
  const data = await res.json();
  cachedToken = { value: data.access_token, expiresAt: Date.now() + (data.expires_in - 60) * 1000 };
  return cachedToken.value;
}

// Service-role client: validates user tokens and upserts games.
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// IGDB allows 4 requests/s per app: cache results per query (per isolate).
// Games are upserted on a miss only -- a cached result was already upserted.
type Game = ReturnType<typeof mapGames>[number];
const searchCache = makeTtlCache<Game[]>(5 * 60 * 1000, 500);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get('origin'));
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  // Signed-in users only (Twitch login). The publishable key is not a user token.
  const token = bearerToken(req.headers.get('authorization'));
  if (!token) return json({ error: 'unauthorized' }, 401);
  try {
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user) return json({ error: 'unauthorized' }, 401);
  } catch (_) {
    return json({ error: 'unauthorized' }, 401);
  }

  let q = '';
  try {
    const body = await req.json();
    q = typeof body?.q === 'string' ? body.q : '';
  } catch (_) { /* fall through to too-short */ }
  q = cleanQuery(q);
  if (q.length < 2) return json({ error: 'query_too_short' }, 400);

  const key = cacheKey(q);
  const hit = searchCache.get(key);
  if (hit) return json({ games: hit });

  try {
    const query = buildQuery(q);
    const callIgdb = async () =>
      fetch('https://api.igdb.com/v4/games', {
        method: 'POST',
        headers: {
          'Client-ID': Deno.env.get('TWITCH_CLIENT_ID') ?? '',
          'Authorization': `Bearer ${await getToken()}`,
          'Content-Type': 'text/plain',
        },
        body: query,
      });
    let res = await callIgdb();
    if (res.status === 401) {
      cachedToken = null;
      await res.body?.cancel();
      res = await callIgdb();
    }
    if (res.status === 429) { // rate limited: retry once after a short pause
      await res.body?.cancel();
      await sleep(350);
      res = await callIgdb();
    }
    if (!res.ok) throw new Error(`igdb ${res.status}`);
    const games = mapGames(await res.json());

    if (games.length) {
      const now = new Date().toISOString();
      const { error } = await admin.from('games').upsert(games.map((g) => ({ ...g, fetched_at: now })));
      if (error) throw new Error(`games upsert: ${error.message}`);
    }
    searchCache.set(key, games);
    return json({ games });
  } catch (e) {
    console.error('igdb-search failed', e);
    return json({ error: 'igdb_failed' }, 502);
  }
});
