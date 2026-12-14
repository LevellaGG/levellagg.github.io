import { createClient } from 'npm:@supabase/supabase-js@2';
import { isFresh, redemptionRow, REDEMPTION_TYPE, verifySignature } from './lib.ts';

// Twitch EventSub webhook: credits for channel point redemptions.
// Deploy with JWT verification OFF (--no-verify-jwt): Twitch calls it without a Supabase token. Every message is
// checked against the HMAC signature made with TWITCH_EVENTSUB_SECRET (the secret given when subscribing).

const secret = Deno.env.get('TWITCH_EVENTSUB_SECRET') ?? '';

// Service-role client: the only writer of point_credits.
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const empty = (status: number) => new Response(null, { status });

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return empty(405);

  const body = await req.text();
  const header = (name: string) => req.headers.get(name) ?? '';
  const id = header('twitch-eventsub-message-id');
  const timestamp = header('twitch-eventsub-message-timestamp');
  const signature = header('twitch-eventsub-message-signature');
  if (!(await verifySignature(secret, id, timestamp, body, signature)) || !isFresh(timestamp, Date.now())) {
    return empty(403);
  }

  let message: any;
  try {
    message = JSON.parse(body);
  } catch (_) {
    return empty(400);
  }

  switch (header('twitch-eventsub-message-type')) {
    case 'webhook_callback_verification':
      // Twitch checks the endpoint when subscribing: answer with the challenge as plain text
      return new Response(String(message?.challenge ?? ''), { status: 200, headers: { 'Content-Type': 'text/plain' } });
    case 'revocation':
      console.warn('eventsub subscription revoked', message?.subscription?.type, message?.subscription?.status);
      return empty(204);
    case 'notification':
      break;
    default:
      return empty(204);
  }
  if (message?.subscription?.type !== REDEMPTION_TYPE) return empty(204);

  const { data: rewards, error } = await admin.from('point_rewards').select('reward_id, credits');
  if (error) {
    console.error('point_rewards read failed', error.message);
    return empty(500); // Twitch sends the message again
  }
  const row = redemptionRow(message.event, rewards ?? []);
  if (!row) return empty(204);

  // A redelivered event has the same redemption id: counted once
  const { error: insertError } = await admin.from('point_credits')
    .upsert(row, { onConflict: 'redemption_id', ignoreDuplicates: true });
  if (insertError) {
    console.error('point_credits insert failed', insertError.message);
    return empty(500);
  }
  return empty(204);
});
