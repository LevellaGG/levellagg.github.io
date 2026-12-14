// Writes the archive from Supabase into public/data.json before the build, so the deployed site always ships a
// fresh copy to fall back on when the database is unreachable.
//   node scripts/export-archive.mjs          the live project (what deploy.yml runs)
//   node scripts/export-archive.mjs --dev    the dev project, to try it locally (then: git checkout public/data.json)
// Reads with the publishable key from src/environments (read-only, already public in the site). Never fails the
// deploy: without the database it keeps the live site's games, then the committed file.
import { readFile, writeFile } from 'node:fs/promises';
import { rowToGame } from '../src/app/archive/archive-rows.ts';
import { mergeSnapshot } from './archive-snapshot.ts';

const DATA = new URL('../public/data.json', import.meta.url);
const LIVE = 'https://levellagg.github.io/data.json';
const dev = process.argv.includes('--dev');

const { environment } = await import(dev ? '../src/environments/environment.development.ts' : '../src/environments/environment.ts');

async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

async function dbGames() {
  const { url, key } = environment.supabase;
  try {
    const rows = await getJson(`${url}/rest/v1/archive_games?select=*&order=created_at.asc,id.asc`, { apikey: key });
    return rows.map(rowToGame);
  } catch (e) {
    console.warn(`archive: database unreachable (${e.message})`);
    return null;
  }
}

async function liveData() {
  try {
    return await getJson(LIVE);
  } catch (e) {
    console.warn(`archive: live data.json unreachable (${e.message})`);
    return null;
  }
}

const committed = JSON.parse(await readFile(DATA, 'utf8'));
const games = await dbGames();
const { data, source } = mergeSnapshot(committed, games, games && games.length ? null : await liveData());
await writeFile(DATA, JSON.stringify(data, null, 2) + '\n');
console.log(`archive: ${data.games.length} games from the ${source} written to public/data.json`);
