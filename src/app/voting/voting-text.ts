// Text helpers of the voting tab
import type { SearchGame } from '../shared/igdb-search.ts';

// Round status -> translation key of its chip
export const ROUND_CHIP: Record<string, string> = { open: 'voting.chip.open', closed: 'voting.chip.closed', done: 'voting.chip.done' };

export function gameMeta(g: Pick<SearchGame, 'release_year' | 'platforms'>): string {
  const pl = Array.isArray(g.platforms) ? g.platforms.slice(0, 4).join(', ') : '';
  return [g.release_year, pl].filter(Boolean).join(' · ');
}
