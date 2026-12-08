// Text helpers of the choose tab (chooseVotes / chooseMeta / chooseDate / CHOOSE_CHIP in js/rounds.js)
import { plural } from '../core/text.ts';
import { SearchGame } from '../core/types.ts';

export const CHOOSE_CHIP: Record<string, string> = { open: 'Приём игр открыт', closed: 'Приём закрыт', done: 'Победитель выбран' };

export function chooseVotes(n: unknown): string {
  const v = Number(n) || 0;
  return `${v} ${plural(v, 'голос', 'голоса', 'голосов')}`;
}

export function chooseMeta(g: Pick<SearchGame, 'release_year' | 'platforms'>): string {
  const pl = Array.isArray(g.platforms) ? g.platforms.slice(0, 4).join(', ') : '';
  return [g.release_year, pl].filter(Boolean).join(' · ');
}

export function chooseDate(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
}
