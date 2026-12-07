// Pure helpers for the igdb-search edge function (no imports, erasable TS only).

// game_type filter ids: 0 main_game, 4 standalone_expansion, 8 remake,
// 9 remaster, 10 expanded_game, 11 port.
// Verification: IGDB docs (api-docs.igdb.com) list these ids/names in the Game
// enum table (the deprecated `category` field, which `game_type` replaces with
// the same ids). The Game Type endpoint page itself has no enum table in the
// fetched text, so ids are verified via the legacy enum only; confirm live in Task 9.
const GAME_TYPES = '0,4,8,9,10,11';

// Browser Origin has no path: the live site https://levellagg.github.io/levellaggames.github.io/
// sends "https://levellagg.github.io".
const ALLOWED_ORIGINS = [
  'https://levellagg.github.io',
  'http://localhost:8000',
  'http://127.0.0.1:8000',
];

export function cleanQuery(q: string): string {
  return q.replace(/["\\;]/g, '').replace(/[\r\n]+/g, ' ').trim().slice(0, 60).trim();
}

export function mapGames(raw: any[]): ReturnType<typeof mapGame>[] {
  return (Array.isArray(raw) ? raw : [])
    .filter((r) => r && typeof r.id === 'number' && typeof r.name === 'string' && r.name.length > 0)
    .map(mapGame);
}

export function buildQuery(q: string, limit = 20): string {
  const clean = cleanQuery(q);
  return `search "${clean}"; fields name,cover.image_id,first_release_date,platforms.abbreviation; where game_type = (${GAME_TYPES}); limit ${limit};`;
}

export function mapGame(raw: any): {
  igdb_id: number;
  name: string;
  cover_url: string | null;
  release_year: number | null;
  platforms: string[];
} {
  const imageId = raw?.cover?.image_id;
  const ts = raw?.first_release_date;
  return {
    igdb_id: raw.id,
    name: raw.name,
    cover_url: imageId ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${imageId}.jpg` : null,
    release_year: typeof ts === 'number' ? new Date(ts * 1000).getUTCFullYear() : null,
    platforms: Array.isArray(raw.platforms)
      ? raw.platforms.map((p: any) => p?.abbreviation).filter((a: unknown): a is string => typeof a === 'string' && a.length > 0)
      : [],
  };
}

export function corsHeaders(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

// Cache key for a search: cleaned + lowercased, so "Zelda" and "zelda " share an entry.
export function cacheKey(q: string): string {
  return cleanQuery(q).toLowerCase();
}

// Tiny in-memory TTL cache with a size cap (oldest inserted entry evicted first).
// `now` is injectable for tests.
export function makeTtlCache<T>(ttlMs: number, max: number, now: () => number = Date.now) {
  const map = new Map<string, { value: T; expiresAt: number }>();
  return {
    get(key: string): T | undefined {
      const hit = map.get(key);
      if (!hit) return undefined;
      if (now() >= hit.expiresAt) { map.delete(key); return undefined; }
      return hit.value;
    },
    set(key: string, value: T): void {
      map.delete(key); // re-insert at the end (newest)
      map.set(key, { value, expiresAt: now() + ttlMs });
      while (map.size > max) map.delete(map.keys().next().value as string);
    },
    size(): number { return map.size; },
  };
}

// "Bearer <token>" -> token; anything else -> null.
export function bearerToken(header: string | null): string | null {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header ?? '');
  return m ? m[1] : null;
}
