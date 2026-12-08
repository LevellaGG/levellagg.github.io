export const GENERIC_ERROR = 'Что-то пошло не так, попробуй ещё раз';

export function errorText(err: unknown): string {
  const e = err as { message?: unknown; code?: unknown } | null | undefined;
  const msg = String((e && e.message) || '');
  const code = e && e.code;
  if (msg.includes('not_admin')) return 'Только для админов';
  if (msg.includes('round_not_open') || code === '42501' || /row-level security/i.test(msg)) return 'Приём игр закрыт';
  if (msg.includes('round_already_open')) return 'Раунд уже открыт';
  if (msg.includes('round_not_closed')) return 'Сначала закрой приём';
  if (msg.includes('round_done')) return 'Раунд уже завершён';
  if (msg.includes('round_not_found')) return 'Раунд не найден';
  if (msg.includes('unauthorized')) return 'Войди через Twitch';
  if (msg.includes('no_votes_for_game')) return 'За эту игру никто не голосовал';
  return GENERIC_ERROR;
}

// RLS on update/delete votes (status='open' in USING) silently returns 0 rows on a closed round
export function requireRows<T>(rows: T[] | null): T[] {
  if (!rows || !rows.length) throw { message: 'round_not_open' };
  return rows;
}
