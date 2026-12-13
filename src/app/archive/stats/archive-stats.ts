// Numbers of the stats tab
import { hasRec, STATUSES, type Game, type GameStatus } from '../game/game.ts';
import { tagCounts } from '../filters/archive-filter.ts';

export interface YearStats {
  year: number;
  games: Game[];
  recCount: number;
  tagCounts: Map<string, number>;
}

export interface ArchiveStats {
  total: number;
  years: number[];                       // ascending
  byYear: YearStats[];                   // ascending, same order as years
  maxPerYear: number;                    // at least 1
  recCount: number;
  doneCount: number;
  recPct: number;                        // rounded %, 0 for an empty archive
  donePct: number;
  bestYear: { year: number; count: number } | null;   // first year with the most games
  tags: { tag: string; count: number }[];             // most used first
  tagMax: number;                        // at least 1
  allTags: string[];
  statusCounts: { status: GameStatus; count: number }[];   // in STATUSES order
  statusMax: number;                     // at least 1
}

export function archiveStats(games: Game[]): ArchiveStats {
  const total = games.length;
  const years = [...new Set(games.map(g => g.year))].sort((a, b) => a - b);
  const byYear: YearStats[] = years.map(year => {
    const list = games.filter(g => g.year === year);
    const counts = new Map<string, number>();
    for (const g of list) for (const t of g.tags) counts.set(t, (counts.get(t) || 0) + 1);
    return { year, games: list, recCount: list.filter(hasRec).length, tagCounts: counts };
  });
  const maxPerYear = Math.max(1, ...byYear.map(x => x.games.length));
  const recCount = games.filter(hasRec).length;
  const doneCount = games.filter(g => g.status === 'completed').length;
  let bestYear: ArchiveStats['bestYear'] = null;
  for (const y of byYear) if (y.games.length > (bestYear?.count || 0)) bestYear = { year: y.year, count: y.games.length };
  const tags = tagCounts(games);
  const statusCounts = STATUSES.map(status => ({ status, count: games.filter(g => g.status === status).length }));
  const pct = (n: number) => total ? Math.round(n / total * 100) : 0;
  return {
    total, years, byYear, maxPerYear, recCount, doneCount,
    recPct: pct(recCount), donePct: pct(doneCount), bestYear,
    tags,
    tagMax: Math.max(1, ...tags.map(t => t.count)),
    allTags: tags.map(t => t.tag),
    statusCounts,
    statusMax: Math.max(1, ...statusCounts.map(s => s.count)),
  };
}
