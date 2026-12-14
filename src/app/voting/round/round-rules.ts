// Pure round logic (no DOM or network)
import { normalizeTitle } from '../../archive/game/game-text.ts';
import type { Game } from '../../archive/game/game.ts';
import type { Round, TallyRow } from './round.ts';

export type RoundState = 'none' | 'open-guest' | 'open-voter' | 'closed' | 'done';
export type AdminAction = 'open' | 'close' | 'reopen' | 'reopen-or-open';

export function roundState(round: Pick<Round, 'status'> | null, session: unknown, myVote?: number | null): RoundState {
  if (!round) return 'none';
  if (round.status === 'done') return 'done';
  if (round.status === 'closed') return 'closed';
  return session ? 'open-voter' : 'open-guest';
}

// Whether a game with this title is in the archive (title or any of altTitles, comma-separated)
export function archiveMatch(name: string, archiveGames: Pick<Game, 'title' | 'altTitles'>[] | null): boolean {
  const n = normalizeTitle(name);
  if (!n) return false;
  return (archiveGames || []).some(g =>
    normalizeTitle(g.title) === n ||
    String(g.altTitles || '').split(',').some(a => normalizeTitle(a) === n));
}

// A round with stakes is weighed by points; rounds from before the stakes by votes
export function usesPoints(rows: { points?: number | string }[] | null): boolean {
  return (rows || []).some(r => Number(r.points) > 0);
}

// Round game list: more points (or votes, before the stakes) rank higher, ties go to whichever was proposed first
export function sortTally<T extends Pick<TallyRow, 'vote_count' | 'first_at'> & { points?: number | string }>(rows: T[] | null): T[] {
  const byPoints = usesPoints(rows);
  const score = (r: T) => Number(byPoints ? r.points : r.vote_count) || 0;
  return (rows || []).slice().sort((a, b) =>
    (score(b) - score(a)) ||
    (new Date(a.first_at).getTime() - new Date(b.first_at).getTime()));
}

// Small IGDB cover for search rows
export function thumbUrl(url: string | null | undefined): string {
  return String(url || '').replace('/t_cover_big/', '/t_cover_small/');
}

// What the admin can do with the current round.
// A closed round with no games can be neither spun nor finished, so we offer both reopening it and starting a new one.
export function adminAction(round: Pick<Round, 'status'> | null, gameCount?: number): AdminAction {
  if (!round || round.status === 'done') return 'open';
  if (round.status === 'open') return 'close';
  return gameCount === 0 ? 'reopen-or-open' : 'reopen';
}
