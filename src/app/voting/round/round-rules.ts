// Pure round logic (no DOM or network)
import { normalizeTitle } from '../../archive/game/game-text.ts';
import type { Game } from '../../archive/game/game.ts';
import type { Round, TallyRow } from './round.ts';

export type RoundState = 'none' | 'open-guest' | 'open-voter' | 'closed' | 'done';
export type AdminAction = 'open' | 'close' | 'reopen' | 'reopen-or-open';
export type SearchActionKind = 'rejected' | 'mine' | 'support' | 'pick';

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

// Round game list: more votes rank higher, ties go to whichever was proposed first
export function sortTally<T extends Pick<TallyRow, 'vote_count' | 'first_at'>>(rows: T[] | null): T[] {
  return (rows || []).slice().sort((a, b) =>
    (Number(b.vote_count) - Number(a.vote_count)) ||
    (new Date(a.first_at).getTime() - new Date(b.first_at).getTime()));
}

// Small IGDB cover for search rows
export function thumbUrl(url: string | null | undefined): string {
  return String(url || '').replace('/t_cover_big/', '/t_cover_small/');
}

export interface SearchActionCtx {
  tallyIds?: number[];
  rejectedIds?: number[];
  myVote?: number | null;
}

// Button for a search result; `labelKey` is the translation key of its text
export function searchAction(igdbId: number, ctx?: SearchActionCtx): { kind: SearchActionKind; labelKey: string; disabled: boolean } {
  const c = ctx || {};
  if ((c.rejectedIds || []).includes(igdbId)) return { kind: 'rejected', labelKey: 'voting.action.rejected', disabled: true };
  if (c.myVote === igdbId) return { kind: 'mine', labelKey: 'voting.action.mine', disabled: true };
  if ((c.tallyIds || []).includes(igdbId)) return { kind: 'support', labelKey: 'voting.action.support', disabled: false };
  return { kind: 'pick', labelKey: 'voting.action.pick', disabled: false };
}

// What the admin can do with the current round.
// A closed round with no games can be neither spun nor finished, so we offer both reopening it and starting a new one.
export function adminAction(round: Pick<Round, 'status'> | null, gameCount?: number): AdminAction {
  if (!round || round.status === 'done') return 'open';
  if (round.status === 'open') return 'close';
  return gameCount === 0 ? 'reopen-or-open' : 'reopen';
}
