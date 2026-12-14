import type { Game } from '../game/game.ts';

// The playthrough form as the admin types it: every field is text
export interface DetailsInput {
  tags: string;
  rating: string;
  deaths: string;
  reloads: string;
  notes: string;
}

// What archive_set_details takes; empty fields are null (the review is '')
export interface Details {
  tags: string[];
  rating: number | null;
  deaths: number | null;
  reloads: number | null;
  notes: string;
}

// The field that does not parse
export type DetailsField = 'rating' | 'deaths' | 'reloads';

const text = (n: number | null | undefined): string => (n == null ? '' : String(n));

export function detailsFromGame(g: Pick<Game, 'tags' | 'rating' | 'deaths' | 'reloads' | 'notes'>): DetailsInput {
  return {
    tags: (g.tags || []).join(', '),
    rating: text(g.rating),
    deaths: text(g.deaths),
    reloads: text(g.reloads),
    notes: g.notes || '',
  };
}

// '' → null, a whole number from 0 → that number, anything else → undefined
function count(s: string): number | null | undefined {
  const t = s.trim();
  if (!t) return null;
  return /^\d+$/.test(t) ? Number(t) : undefined;
}

// 1-10 in steps of 0.5; a comma works as the decimal point
function rating(s: string): number | null | undefined {
  const t = s.trim().replace(',', '.');
  if (!t) return null;
  if (!/^\d+(\.\d+)?$/.test(t)) return undefined;
  const n = Number(t);
  return n >= 1 && n <= 10 && Number.isInteger(n * 2) ? n : undefined;
}

// The parsed form, or the first field that does not parse. The database checks the limits again.
export function parseDetails(input: DetailsInput): Details | DetailsField {
  const r = rating(input.rating);
  if (r === undefined) return 'rating';
  const deaths = count(input.deaths);
  if (deaths === undefined) return 'deaths';
  const reloads = count(input.reloads);
  if (reloads === undefined) return 'reloads';
  return {
    tags: input.tags.split(',').map(t => t.trim()).filter(Boolean),
    rating: r,
    deaths,
    reloads,
    notes: input.notes.trim(),
  };
}
