// Pure archive logic extracted from the old js/app.js (filtering, grouping, numbering, stats)
import { normalize, STATUS } from './text.ts';
import type { ArchiveFilter, Game, GameStatus } from './types.ts';

export const hasRec = (g: Game): boolean => !!g.links && g.links.length > 0;

// Within a year: by month (no month last), then by title
export const chrono = (a: Game, b: Game): number =>
  ((a.month || 13) - (b.month || 13)) || a.title.localeCompare(b.title, 'ru');

export function filterGames(games: Game[], f: ArchiveFilter, opts: { ignoreYear?: boolean } = {}): Game[] {
  const q = normalize(f.q.trim());
  return games.filter(g => {
    if (!opts.ignoreYear && f.year !== 'all' && g.year !== f.year) return false;
    if (f.status && g.status !== f.status) return false;
    if (f.rec === 'yes' && !hasRec(g)) return false;
    if (f.rec === 'no' && hasRec(g)) return false;
    for (const t of f.tags) if (!g.tags.includes(t)) return false;
    if (q && !normalize(g.title + ' ' + (g.altTitles || '')).includes(q)) return false;
    return true;
  });
}

// Game number within the year (chronological, across all games of the year, as in the table), by game id
export function numberingByYear(games: Game[]): Map<string, number> {
  const map = new Map<string, number>();
  const byYear = new Map<number, Game[]>();
  for (const g of games) {
    if (!byYear.has(g.year)) byYear.set(g.year, []);
    byYear.get(g.year)!.push(g);
  }
  for (const list of byYear.values()) list.sort(chrono).forEach((g, i) => map.set(g.id, i + 1));
  return map;
}

// Years descending, games of each year in chronological order
export function groupByYear(list: Game[]): { year: number; games: Game[] }[] {
  const byYear = new Map<number, Game[]>();
  for (const g of list) {
    if (!byYear.has(g.year)) byYear.set(g.year, []);
    byYear.get(g.year)!.push(g);
  }
  return [...byYear.keys()].sort((a, b) => b - a).map(year => ({ year, games: byYear.get(year)!.sort(chrono) }));
}

// Per-year counts of games matching the filter, ignoring the year itself
export function yearCounts(games: Game[], f: ArchiveFilter): Map<number, number> {
  const counts = new Map<number, number>();
  for (const g of filterGames(games, f, { ignoreYear: true })) counts.set(g.year, (counts.get(g.year) || 0) + 1);
  return counts;
}

// Tags with usage counts, most used first (ties keep first-seen order)
export function tagCounts(games: Game[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const g of games) for (const t of g.tags) counts.set(t, (counts.get(t) || 0) + 1);
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count);
}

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
  statusCounts: { status: GameStatus; count: number }[];   // in STATUS order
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
  const statusCounts = (Object.keys(STATUS) as GameStatus[]).map(status => ({ status, count: games.filter(g => g.status === status).length }));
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
