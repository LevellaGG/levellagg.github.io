import type { Game, GameStatus } from '../game/game.ts';

// The period form as typed (selects give strings; '' is "month unknown" or "no end")
export interface PeriodInput {
  year: string;
  month: string;
  endYear: string;
  endMonth: string;
}

// What archive_set_period() takes
export interface Period {
  year: number;
  month: number | null;
  endYear: number | null;
  endMonth: number | null;
}

// The archive lists years from this one on
const FIRST_YEAR = 2015;

// Only a completed or dropped game has an end
export function hasEnd(status: GameStatus): boolean {
  return status === 'completed' || status === 'dropped';
}

export function periodFromGame(g: Game): PeriodInput {
  const s = (n: number | null | undefined) => (n == null ? '' : String(n));
  return { year: s(g.year), month: s(g.month), endYear: s(g.endYear), endMonth: s(g.endMonth) };
}

// Years to pick from, newest first: the archive's range up to next year, plus any year the game already has
export function yearOptions(currentYear: number, g: Pick<Game, 'year' | 'endYear'>): number[] {
  const years = new Set<number>();
  for (let y = currentYear + 1; y >= FIRST_YEAR; y--) years.add(y);
  for (const y of [g.year, g.endYear]) if (y) years.add(y);
  return [...years].sort((a, b) => b - a);
}

// The period to save, or 'period' when it does not make sense (no start year, no end year for a finished game,
// or the end before the start). The database checks the same.
export function parsePeriod(input: PeriodInput, status: GameStatus): Period | 'period' {
  const num = (s: string) => (s === '' ? null : Number(s));
  const year = num(input.year);
  const month = num(input.month);
  if (year == null) return 'period';
  if (!hasEnd(status)) return { year, month, endYear: null, endMonth: null };
  const endYear = num(input.endYear);
  const endMonth = num(input.endMonth);
  if (endYear == null || endYear < year) return 'period';
  if (endYear === year && month != null && endMonth != null && endMonth < month) return 'period';
  return { year, month, endYear, endMonth };
}
