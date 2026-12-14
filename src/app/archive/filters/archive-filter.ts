// Archive list logic: filtering, grouping and numbering by year, filter counts
import { hasRec, type ArchiveFilter, type Game } from '../game/game.ts';
import { normalize } from '../game/game-text.ts';

// Within a year: by month (no month last), then in the order the games were added, then by title
export const chrono = (a: Game, b: Game): number =>
  ((a.month || 13) - (b.month || 13)) ||
  String(a.createdAt || '').localeCompare(String(b.createdAt || '')) ||
  a.title.localeCompare(b.title, 'ru');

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
