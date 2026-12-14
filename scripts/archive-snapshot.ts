// Pure merge step of scripts/export-archive.mjs (no imports at runtime, so node --test can load it)
import type { ArchiveData, Game } from '../src/app/archive/game/game.ts';

export type SnapshotSource = 'database' | 'live site' | 'committed';

// The data.json to ship: the database games if there are any, else the games of the live site's data.json,
// else the committed file as it is. Settings (theme) always come from the committed file.
// An empty list counts as no answer, so a database without the imported games never wipes the archive.
export function mergeSnapshot(
  committed: ArchiveData,
  dbGames: Game[] | null,
  live: Partial<ArchiveData> | null,
): { data: ArchiveData; source: SnapshotSource } {
  if (dbGames && dbGames.length) return { data: { settings: committed.settings, games: dbGames }, source: 'database' };
  if (live && Array.isArray(live.games) && live.games.length) {
    return { data: { settings: committed.settings, games: live.games }, source: 'live site' };
  }
  return { data: committed, source: 'committed' };
}
