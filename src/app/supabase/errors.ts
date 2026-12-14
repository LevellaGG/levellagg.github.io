export const GENERIC_ERROR_KEY = 'errors.generic';

// Maps a Supabase/RPC error to the translation key of its message
export function errorKey(err: unknown): string {
  const e = err as { message?: unknown; code?: unknown } | null | undefined;
  const msg = String((e && e.message) || '');
  const code = e && e.code;
  if (msg.includes('not_admin')) return 'errors.notAdmin';
  if (msg.includes('not_allowed')) return 'errors.notAllowed';
  if (msg.includes('archive_bad_url')) return 'errors.archiveBadUrl';
  if (msg.includes('archive_bad_value')) return 'errors.archiveBadValue';
  if (msg.includes('archive_game_not_found')) return 'errors.archiveGameNotFound';
  if (msg.includes('stake_too_small')) return 'errors.stakeTooSmall';
  if (msg.includes('not_enough_credits')) return 'errors.notEnoughCredits';
  if (msg.includes('stake_other_game')) return 'errors.stakeOtherGame';
  if (msg.includes('game_rejected')) return 'errors.gameRejected';
  if (msg.includes('game_not_found')) return 'errors.gameNotFound';
  if (msg.includes('bad_amount')) return 'errors.badAmount';
  if (msg.includes('round_not_open') || code === '42501' || /row-level security/i.test(msg)) return 'errors.roundNotOpen';
  if (msg.includes('round_already_open')) return 'errors.roundAlreadyOpen';
  if (msg.includes('round_not_closed')) return 'errors.roundNotClosed';
  if (msg.includes('round_done')) return 'errors.roundDone';
  if (msg.includes('round_not_found')) return 'errors.roundNotFound';
  if (msg.includes('unauthorized')) return 'errors.unauthorized';
  if (msg.includes('no_votes_for_game')) return 'errors.noVotesForGame';
  return GENERIC_ERROR_KEY;
}

// The archive has no rounds: a refused call (signed out, or no longer an admin) means "admins only"
export function archiveErrorKey(err: unknown): string {
  const key = errorKey(err);
  return key === 'errors.roundNotOpen' || key === 'errors.unauthorized' ? 'errors.notAdmin' : key;
}

// Short codes the points-connect function answers with -> their message
const POINTS_ERRORS = [
  'twitch_token_invalid', 'twitch_app_mismatch', 'twitch_account_mismatch', 'twitch_scope_missing', 'twitch_forbidden',
  'reward_title_taken', 'eventsub_secret_missing',
];

export function pointsErrorKey(code: unknown): string {
  if (code === 'not_admin') return 'errors.notAdmin';
  if (code === 'unauthorized') return 'errors.unauthorized';
  if (typeof code === 'string' && POINTS_ERRORS.includes(code)) {
    return 'points.errors.' + code.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());
  }
  return GENERIC_ERROR_KEY;
}
