export const GENERIC_ERROR_KEY = 'errors.generic';

// Maps a Supabase/RPC error to the translation key of its message
export function errorKey(err: unknown): string {
  const e = err as { message?: unknown; code?: unknown } | null | undefined;
  const msg = String((e && e.message) || '');
  const code = e && e.code;
  if (msg.includes('not_admin')) return 'errors.notAdmin';
  if (msg.includes('round_not_open') || code === '42501' || /row-level security/i.test(msg)) return 'errors.roundNotOpen';
  if (msg.includes('round_already_open')) return 'errors.roundAlreadyOpen';
  if (msg.includes('round_not_closed')) return 'errors.roundNotClosed';
  if (msg.includes('round_done')) return 'errors.roundDone';
  if (msg.includes('round_not_found')) return 'errors.roundNotFound';
  if (msg.includes('unauthorized')) return 'errors.unauthorized';
  if (msg.includes('no_votes_for_game')) return 'errors.noVotesForGame';
  return GENERIC_ERROR_KEY;
}

// RLS on update/delete votes (status='open' in USING) silently returns 0 rows on a closed round
export function requireRows<T>(rows: T[] | null): T[] {
  if (!rows || !rows.length) throw { message: 'round_not_open' };
  return rows;
}
