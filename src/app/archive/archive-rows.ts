import type { Game, GameLink, GameStatus } from './game/game.ts';

// One row of public.archive_games as PostgREST returns it (numeric columns may come as strings)
export interface ArchiveRow {
  id: string;
  title: string;
  alt_titles: string | null;
  year: number;
  month: number | null;
  end_year: number | null;
  end_month: number | null;
  status: GameStatus;
  tags: string[] | null;
  links: unknown[] | null;
  cover: string | null;
  notes: string | null;
  rating: number | string | null;
  deaths: number | null;
  reloads: number | null;
  igdb_id: number | string | null;
  created_at: string;
  updated_at: string;
}

const num = (v: number | string | null | undefined): number | null => (v == null || v === '' ? null : Number(v));

function toLinks(raw: unknown[] | null): GameLink[] {
  return (raw || []).flatMap(l => {
    const { url, label } = (l || {}) as Partial<GameLink>;
    if (!url) return [];
    return [label ? { url, label } : { url }];
  });
}

// A database row in the shape data.json uses, so the rest of the app does not care where games came from
export function rowToGame(r: ArchiveRow): Game {
  return {
    id: r.id,
    title: r.title,
    altTitles: r.alt_titles ?? '',
    year: r.year,
    month: r.month,
    endYear: r.end_year,
    endMonth: r.end_month,
    status: r.status,
    tags: r.tags ?? [],
    links: toLinks(r.links),
    cover: r.cover ?? '',
    notes: r.notes ?? '',
    rating: num(r.rating),
    deaths: r.deaths,
    reloads: r.reloads,
    igdbId: num(r.igdb_id),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}
