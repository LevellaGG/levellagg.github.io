// Shared helpers for database tests: an in-memory Postgres (PGlite) loaded with
// the Supabase auth stub and supabase/schema.sql.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

/** Fresh database: auth stub, then schema. The session starts as the owner (superuser). */
export async function makeDb() {
  const db = new PGlite();
  await db.exec(read('./sql/auth-stub.sql'));
  await db.exec(read('../supabase/schema.sql'));
  return db;
}

/** Act as a logged-in user (role authenticated, auth.uid() = uuid). */
export async function asUser(db, uuid) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uuid]);
  await db.exec('set role authenticated');
}

/** Act as an anonymous visitor (role anon, auth.uid() = null). */
export async function asAnon(db) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', '', false)");
  await db.exec('set role anon');
}

/** Act as the database owner (superuser, bypasses RLS). */
export async function asOwner(db) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', '', false)");
}

/** Create an auth user plus its Twitch identity (which fills profiles). Leaves the session as owner. */
export async function addUser(db, uuid, name) {
  await asOwner(db);
  const meta = JSON.stringify({ nickname: name, avatar_url: `https://cdn.test/${name}.png` });
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, aud, role)
     values ($1, $2, $3, 'authenticated', 'authenticated')`,
    [uuid, `${name.toLowerCase()}@example.test`, meta]
  );
  await db.query(
    `insert into auth.identities (user_id, provider, provider_id, identity_data)
     values ($1, 'twitch', $2, $3)`,
    [uuid, `twitch-${name}`, meta]
  );
}

/** Insert a cached IGDB game. Leaves the session as owner. */
export async function addGame(db, igdbId, name) {
  await asOwner(db);
  await db.query('insert into games (igdb_id, name) values ($1, $2)', [igdbId, name]);
}
