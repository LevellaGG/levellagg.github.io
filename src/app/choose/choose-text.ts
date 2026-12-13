// Text helpers of the choose tab
import { SearchGame } from '../core/types.ts';

// Round status -> translation key of its chip
export const CHOOSE_CHIP: Record<string, string> = { open: 'choose.chip.open', closed: 'choose.chip.closed', done: 'choose.chip.done' };

export function chooseMeta(g: Pick<SearchGame, 'release_year' | 'platforms'>): string {
  const pl = Array.isArray(g.platforms) ? g.platforms.slice(0, 4).join(', ') : '';
  return [g.release_year, pl].filter(Boolean).join(' · ');
}
