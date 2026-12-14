import { normalizeTitle } from '../game/game-text.ts';
import type { Game } from '../game/game.ts';
import type { SearchGame } from '../../shared/igdb-search.ts';

// IGDB search returns the small card cover; the archive card is wider, so it gets the 720p one
export function archiveCover(url: string | null | undefined): string | null {
  return url ? url.replace('/t_cover_big/', '/t_720p/') : null;
}

// The archive game a search result already is: the same IGDB id, or the same title or alternative title
export function findInArchive(
  g: Pick<SearchGame, 'igdb_id' | 'name'>,
  games: Pick<Game, 'id' | 'title' | 'altTitles' | 'igdbId'>[],
): Pick<Game, 'id'> | undefined {
  const n = normalizeTitle(g.name);
  return games.find(a =>
    (a.igdbId != null && Number(a.igdbId) === Number(g.igdb_id)) ||
    (!!n && (normalizeTitle(a.title) === n || String(a.altTitles || '').split(',').some(t => normalizeTitle(t) === n))));
}
