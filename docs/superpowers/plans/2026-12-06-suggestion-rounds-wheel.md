# Game Suggestion Rounds + Wheel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Twitch-logged-in viewers pick one game per round from IGDB; admins open/close rounds and spin a weighted wheel that records the winner — on the existing static GitHub Pages site, backed by Supabase, with a local dev environment.

**Architecture:** The site stays plain HTML/CSS/vanilla JS (no build). The browser talks to Supabase directly via supabase-js (UMD from CDN); all permissions are Postgres RLS + `security definer` RPCs. One Supabase Edge Function proxies IGDB search (holds the Twitch secret) and caches results in a `games` table so votes can only reference real IGDB games. Pure logic lives in small files that run both in the browser and under `node --test`; SQL is tested in Node with PGlite against stubbed Supabase `auth` objects.

**Tech Stack:** Supabase (Postgres, Auth/Twitch, Edge Functions/Deno), supabase-js v2 (CDN UMD), IGDB v4 API, Node 26 (`node --test`, native TS type-stripping), `@electric-sql/pglite` (dev only), Canvas 2D.

**Spec:** `docs/superpowers/specs/2026-12-05-suggestions-wheel-design.md`

## Global Constraints

- No build step; the site must still work as plain files on GitHub Pages. `node_modules` is dev-only and never referenced by pages.
- UI copy in Russian. New UI uses theme variables (`--neon`, `--neon-rgb`, `--pixel`, `--panel`, `--line`, `--text`, `--muted`, `--dim`) so pink and green themes both work.
- Production Supabase: URL `https://wdoigvfdculiwzmuxyyj.supabase.co`, publishable key `sb_publishable_O0CdY24VGgaW7rfXKecaAg_XmZwEbaV`. Dev project values are filled in by the user (Task 9); until then the dev entry holds placeholders.
- Never put a service_role/secret key or Twitch client secret in any file under the repo.
- Escape all user/IGDB-derived text with existing `esc()`; URLs via `safeUrl()` (extend it to allow `https://images.igdb.com/` — it already allows any `https://`).
- One pick per user per round (PK `(round_id, user_id)`); at most one `open` round.
- All SQL files idempotent (`if not exists`, `create or replace`, `drop policy if exists`).
- Browser files that also run in Node end with `if (typeof module === 'object') module.exports = { … };` (package stays CommonJS — no `"type": "module"`).

## Review Focus

1. **Round closes while a viewer has the search open** — server must refuse the vote; UI shows "Приём игр закрыт" and refreshes. Test: `vote insert after close_round fails` (Task 2).
2. **Search text containing `"` `;` `\` or Russian letters** — must not break the IGDB query. Test: `buildQuery escapes quotes and semicolons` (Task 4).
3. **Closed round with 0 or 1 games** — 0: no spin button, message; 1: spin lands on it. Tests: `buildSlices single entry is full circle`, `set_round_winner rejects game without votes` (Tasks 3, 6).
4. **Viewer changes pick** — vote moves; old game with 0 votes vanishes from tally. Test: `changing pick moves the vote` (Task 2).
5. **Rejected game picked again** — blocked in the same round, allowed in the next. Tests: `rejected game cannot be voted in same round`, `rejected game allowed in next round` (Task 3).

---

## File map

| File | Responsibility |
|---|---|
| `package.json` | `npm run dev`, `npm test`, devDependency `@electric-sql/pglite` |
| `scripts/dev-server.mjs` | zero-dependency static server on port 8000 |
| `supabase/schema.sql` | tables, view, functions, triggers, RLS, grants |
| `supabase/seed.sql`, `supabase/reset.sql` | dev data / wipe |
| `supabase/functions/igdb-search/lib.ts` | pure IGDB helpers (no imports) |
| `supabase/functions/igdb-search/index.ts` | Deno handler: auth, token, fetch, upsert |
| `tests/sql/auth-stub.sql` | fake Supabase `auth` schema + roles for PGlite |
| `tests/db-helpers.mjs` | PGlite setup + `asUser/asAnon/asOwner` |
| `tests/*.test.mjs` | node tests |
| `js/common.js` | + `normalizeTitle` |
| `js/backend.js` | env selection, supabase client, API helpers, auth UI |
| `js/wheel-core.js` | pure wheel math |
| `js/wheel.js` | canvas drawing + spin animation |
| `js/rounds-core.js` | pure view-state helpers |
| `js/rounds.js` | «Выбор игры» tab UI |
| `index.html`, `js/app.js`, `css/style.css` | tab, nav login slot, scripts, styles |
| `docs/DEV_SETUP.md` | step-by-step dev + prod setup for the user |

---

### Task 1: Tooling + shared title normalization

**Files:**
- Create: `package.json`, `scripts/dev-server.mjs`, `tests/common.test.mjs`, `.gitignore` (`node_modules/`)
- Modify: `js/common.js` (append)

**Interfaces:**
- Produces: `normalizeTitle(s: string) => string` (global in browser, exported in Node). `npm test` = `node --test tests/`. `npm run dev` serves repo root on `http://localhost:8000`.

- [ ] **Step 1: Write the failing test** `tests/common.test.mjs`

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { normalizeTitle } = createRequire(import.meta.url)('../js/common.js');

test('normalizeTitle lowercases, ё→е, trims, collapses whitespace', () => {
  assert.equal(normalizeTitle('  Ёлка   ПАРТИ\t2 '), 'елка парти 2');
});
test('normalizeTitle handles null', () => assert.equal(normalizeTitle(null), ''));
```

- [ ] **Step 2: Run** `npm test` → FAIL (`normalizeTitle is not a function`). (Create `package.json` first with `"scripts": {"test": "node --test tests/", "dev": "node scripts/dev-server.mjs"}`, `"private": true`.)
- [ ] **Step 3: Implement** `normalizeTitle` in `js/common.js`; append the Node export guard exporting `normalizeTitle, normalize, esc`. Must not break the browser (guarded by `typeof module`).
- [ ] **Step 4: Implement** `scripts/dev-server.mjs`: `node:http` static server, root = repo root, port `process.env.PORT || 8000`, MIME map for html/css/js/json/jpg/png/svg/webp, `/` → `index.html`, 404 otherwise, rejects paths escaping root, `Cache-Control: no-store`. Logs `http://localhost:8000`.
- [ ] **Step 5: Verify** `npm test` PASS; `npm run dev` then open `http://localhost:8000` — archive renders exactly as before.
- [ ] **Step 6: Commit** `git add package.json .gitignore scripts tests js/common.js && git commit -m "chore: dev server, test runner, normalizeTitle"`

---

### Task 2: Database core — tables, profiles, votes RLS

**Files:**
- Create: `supabase/schema.sql`, `tests/sql/auth-stub.sql`, `tests/db-helpers.mjs`, `tests/db-votes.test.mjs`
- Modify: `package.json` (devDependency `@electric-sql/pglite`)

**Interfaces:**
- Produces (SQL): tables `profiles`, `admins`, `games`, `rounds`, `votes`, `round_rejections` exactly as in the spec; `is_admin() returns boolean`; trigger `on_auth_user_saved` on `auth.users` → upsert `profiles(id, twitch_name, avatar_url)` with `twitch_name = coalesce(meta->>'nickname', meta->>'name', meta->>'full_name', meta->>'preferred_username')`, `avatar_url = coalesce(meta->>'avatar_url', meta->>'picture')`.
- Produces (JS test helper): `makeDb() => Promise<PGlite>` (loads auth-stub then schema); `asUser(db, uuid)`, `asAnon(db)`, `asOwner(db)`; `addUser(db, uuid, name) `; `addGame(db, igdbId, name)`.
- auth-stub contents: roles `anon`, `authenticated` (NOLOGIN), schema `auth`, table `auth.users(id uuid pk, email text, raw_user_meta_data jsonb, aud text, role text, created_at timestamptz default now())`, `auth.uid()` = `nullif(current_setting('request.jwt.claim.sub', true), '')::uuid`, `grant usage on schema public, auth to anon, authenticated`.

- [ ] **Step 1: Write failing tests** `tests/db-votes.test.mjs` (each test gets a fresh `makeDb()`; round rows created as owner):

```js
test('profile is created from twitch metadata', ...)        // addUser → profiles.twitch_name === 'Viewer1'
test('anon can read rounds, votes, games, profiles', ...)    // asAnon select count works
test('anon cannot vote', ...)                                 // insert rejects
test('user votes once per round', ...)                       // second insert same round → PK violation
test('user cannot vote as someone else', ...)                // user_id = other → RLS error
test('changing pick moves the vote', ...)                    // update igdb_id → one row, new game
test('user can withdraw while open', ...)                     // delete → 0 rows
test('vote insert after close_round fails', ...)             // owner sets status closed → insert/update/delete rejected
test('vote for unknown game fails', ...)                     // FK violation
test('only one open round', ...)                              // second open insert → unique violation
test('client cannot write games or rounds', ...)             // asUser insert → permission/RLS error
```

- [ ] **Step 2: Run** `npm test` → FAIL (schema missing).
- [ ] **Step 3: Implement `supabase/schema.sql` part 1:** tables + constraints (`rounds.status in ('open','closed','done')`, partial unique index `one_open_round on rounds((true)) where status='open'`), profile trigger (security definer, `search_path = public`), `is_admin()` (security definer, stable), RLS enabled on all tables; select policies `to anon, authenticated using (true)` for profiles/games/rounds/votes/round_rejections; no select policy on `admins`; votes insert/update `with check (user_id = auth.uid() and exists open round and not exists rejection)`, delete `using (user_id = auth.uid() and round open)`; explicit `grant select` to anon/authenticated and `grant insert, update, delete on votes to authenticated`.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat(db): core schema, profiles, vote rules`

---

### Task 3: Database — admin RPCs + tally view

**Files:**
- Modify: `supabase/schema.sql` (append)
- Create: `tests/db-admin.test.mjs`

**Interfaces:**
- Consumes: Task 2 tables and helpers.
- Produces (callable via `supabase.rpc`): `open_round(p_title text) returns rounds`, `close_round(p_round bigint) returns void`, `reopen_round(p_round bigint) returns void`, `reject_game(p_round bigint, p_igdb bigint) returns void` (inserts rejection, deletes its votes), `set_round_winner(p_round bigint, p_igdb bigint) returns void`. All `security definer`, `set search_path = public`, raise `'not_admin'` when `not is_admin()`; other errors raise short codes: `'round_already_open'`, `'round_not_open'`, `'round_not_closed'`, `'round_done'`, `'no_votes_for_game'`.
- Produces view `round_tally (round_id, igdb_id, name, cover_url, release_year, platforms, vote_count, first_name, first_avatar, first_at)` with `security_invoker = true`, granted select to anon/authenticated.

- [ ] **Step 1: Write failing tests**

```js
test('non-admin cannot open/close/reject/set winner', ...)   // each rpc → error 'not_admin'
test('admin opens, closes, reopens round', ...)
test('open_round while one open raises round_already_open', ...)
test('reject_game removes votes and frees the voter', ...)    // voter can then vote another game
test('rejected game cannot be voted in same round', ...)
test('rejected game allowed in next round', ...)
test('set_round_winner requires closed round', ...)          // on open → 'round_not_closed'
test('set_round_winner rejects game without votes', ...)     // 'no_votes_for_game'
test('set_round_winner marks done, reopen then fails', ...)  // status 'done', spun_at set; reopen → 'round_done'
test('round_tally counts votes and names first voter', ...)  // 3 votes on A (first by Viewer1), 1 on B
```

Admin = row in `admins` inserted as owner.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** in `schema.sql`. **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(db): admin round RPCs and tally view`

---

### Task 4: IGDB search Edge Function

**Files:**
- Create: `supabase/functions/igdb-search/lib.ts`, `supabase/functions/igdb-search/index.ts`, `tests/igdb-lib.test.mjs`

**Interfaces:**
- Produces (lib.ts, no imports, type-strippable TS only — no enums/namespaces):
  - `buildQuery(q: string, limit = 20): string` — strips `"`, `;`, `\`, trims to 60 chars; returns `search "<q>"; fields name,cover.image_id,first_release_date,platforms.abbreviation; where game_type = (0,4,8,9,10,11); limit <n>;` (verify `game_type` ids against IGDB docs during implementation; note result in a comment).
  - `mapGame(raw): { igdb_id: number, name: string, cover_url: string | null, release_year: number | null, platforms: string[] }` — cover `https://images.igdb.com/igdb/image/upload/t_cover_big/<image_id>.jpg`; year from unix seconds (UTC).
  - `corsHeaders(origin: string | null): Record<string,string>` — echo origin if in `['https://levellaggames.github.io','http://localhost:8000','http://127.0.0.1:8000']`, else first entry; allow headers `authorization, x-client-info, apikey, content-type`, methods `POST, OPTIONS`.
- Produces (HTTP): `POST /functions/v1/igdb-search` body `{ q }` → `200 { games: Game[] }`; `400 { error: 'query_too_short' }` if `q.trim().length < 2`; `502 { error: 'igdb_failed' }`. JWT verification left ON (default) so only signed-in users can call it.
- index.ts: `Deno.serve`; OPTIONS → 204 with CORS; token via `POST https://id.twitch.tv/oauth2/token?client_id&client_secret&grant_type=client_credentials`, cached in module scope until `expires_in - 60s`; `POST https://api.igdb.com/v4/games` with headers `Client-ID`, `Authorization: Bearer`, body `buildQuery(q)`; upsert mapped games into `games` (`fetched_at = now`) with a service-role client built from `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (`npm:@supabase/supabase-js@2`). Secrets read: `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`.

- [ ] **Step 1: Write failing tests**

```js
test('buildQuery escapes quotes and semicolons', () => {
  const s = buildQuery('Half"Life; 2\\');
  assert.match(s, /^search "HalfLife 2";/);
});
test('buildQuery keeps cyrillic', () => assert.match(buildQuery('Атомик'), /search "Атомик"/));
test('mapGame builds cover url and year', () => {
  assert.deepEqual(mapGame({ id: 1, name: 'X', cover: { image_id: 'abc' }, first_release_date: 1676937600, platforms: [{ abbreviation: 'PC' }] }),
    { igdb_id: 1, name: 'X', cover_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/abc.jpg', release_year: 2023, platforms: ['PC'] });
});
test('mapGame tolerates missing cover/date/platforms', ...)   // cover_url null, release_year null, platforms []
test('corsHeaders echoes allowed origin, falls back otherwise', ...)
```

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** lib.ts + index.ts. **Step 4: Run** → PASS (index.ts is verified live in Task 9).
- [ ] **Step 5: Commit** `feat: IGDB search edge function`

---

### Task 5: Seed + reset data for dev

**Files:**
- Create: `supabase/seed.sql`, `supabase/reset.sql`, `tests/db-seed.test.mjs`

**Interfaces:**
- Consumes: Task 2–3 schema.
- seed.sql: 8 fake users in `auth.users` (ids `00000000-0000-0000-0000-00000000000{1..8}`, emails `viewerN@example.test`, `aud/role = 'authenticated'`, metadata `{"nickname":"FakeViewerN","avatar_url":null}`); 8 `games` rows with ids `9000001..9000008`, real-looking names, `cover_url null` (UI falls back to the existing neon placeholder); one `done` round "Тестовый раунд (прошлый)" with winner `9000001`; one `open` round "Тестовый раунд" with uneven votes (5 games, counts 3/2/1/1/1). Starts by running the reset logic so it's re-runnable.
- reset.sql: deletes all `round_rejections`, `votes`, `rounds`, fake users (`email like '%@example.test'`), and games with `igdb_id >= 9000000`. Leaves real users, admins, cached IGDB games.

- [ ] **Step 1: Write failing tests:** `seed is re-runnable` (run twice, no error, 2 rounds), `seed tally has 5 games with 3/2/1/1/1`, `reset leaves real user and admin`.
- [ ] **Step 2–4:** run FAIL → implement → PASS.
- [ ] **Step 5: Commit** `feat(db): dev seed and reset scripts`

---

### Task 6: Wheel math

**Files:**
- Create: `js/wheel-core.js`, `tests/wheel-core.test.mjs`

**Interfaces:**
- Produces:
  - `buildSlices(entries: {igdb_id, name, vote_count}[]) => {igdb_id, name, weight, start, end}[]` — weight `max(1, vote_count)`; angles in radians, cumulative from 0, last `end === 2π`.
  - `pickWeighted(slices, rand: () => number) => number` (index); `rand` in [0,1).
  - `secureRandom() => number` — `crypto.getRandomValues(new Uint32Array(1))[0] / 2**32`.
  - `targetRotation(slices, index, currentRotation, { turns = 6, jitter = 0.5 }) => number` — final rotation (radians, > currentRotation + turns·2π) such that the pointer at angle `-π/2` (top) falls inside slice `index`, at `start + (end-start)·(0.5 ± jitter/2)`.
  - `sliceAtPointer(slices, rotation) => number` — inverse, used by the test and the UI.
  - `easeOutCubic(t) => number`.

- [ ] **Step 1: Write failing tests**

```js
test('buildSlices single entry is full circle', () => {
  const [s] = buildSlices([{ igdb_id: 1, name: 'A', vote_count: 4 }]);
  assert.equal(s.start, 0); assert.equal(s.end, 2 * Math.PI);
});
test('buildSlices weights by votes, min 1', ...)          // votes [3,0,1] → widths ratio 3:1:1
test('pickWeighted respects boundaries', ...)             // rand 0 → 0; rand 0.999 → last; rand at 3/5 → index 1 for [3,1,1]
test('targetRotation lands pointer inside chosen slice', () => {
  const sl = buildSlices([{vote_count:3},{vote_count:1},{vote_count:1}].map((e,i)=>({igdb_id:i,name:''+i,...e})));
  for (let i = 0; i < 3; i++) for (const r of [0, 1.3, 40]) {
    const t = targetRotation(sl, i, r, {});
    assert.ok(t > r + 6 * 2 * Math.PI - 1e-9);
    assert.equal(sliceAtPointer(sl, t), i);
  }
});
test('easeOutCubic endpoints', ...)                         // 0→0, 1→1
```

- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** `feat: wheel math`

---

### Task 7: Backend client, login, tab shell

**Files:**
- Create: `js/backend.js`, `js/rounds-core.js`, `tests/rounds-core.test.mjs`
- Modify: `index.html` (nav login slot `<div id="authBox">`, tab button `<button class="tab" data-tab="choose">Выбор игры</button>`, `<section id="view-choose" class="hidden"></section>`, scripts: `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2` then `js/backend.js`, `js/rounds-core.js`, `js/wheel-core.js`, `js/wheel.js`, `js/rounds.js` before `js/app.js`), `js/app.js` (tab list includes `choose`; `setTab('choose')` calls `renderChoose()`; on init, `?tab=choose` opens that tab), `css/style.css`.

**Interfaces:**
- Produces (`js/backend.js`, globals):
  - `ENVS = { prod: { url, key }, dev: { url: 'https://DEV_REF.supabase.co', key: 'DEV_PUBLISHABLE_KEY' } }`; `pickEnv(hostname) => 'dev' | 'prod'` (`localhost`, `127.0.0.1` → dev).
  - `sb` (client, `auth.detectSessionInUrl: true`); `api.session()`, `api.signIn()` (redirectTo `location.origin + location.pathname + '?tab=choose'`), `api.signOut()`, `api.isAdmin() => Promise<boolean>`, `api.currentRound() => Promise<Round|null>` (latest by `opened_at`, any status), `api.tally(roundId) => Promise<TallyRow[]>`, `api.myVote(roundId) => Promise<number|null>`, `api.vote(roundId, igdbId)` (upsert on `round_id,user_id`), `api.withdraw(roundId)`, `api.search(q) => Promise<Game[]>` (`sb.functions.invoke('igdb-search', { body: { q } })`), `api.history() => Promise<{round, winner}[]>` (done rounds desc, joined with games), `api.openRound(title)`, `api.closeRound(id)`, `api.reopenRound(id)`, `api.rejectGame(roundId, igdbId)`, `api.setWinner(roundId, igdbId)`.
  - `errorText(err) => string` mapping codes to Russian: `not_admin` → "Только для админов", `round_not_open` / RLS on votes → "Приём игр закрыт", `round_already_open` → "Раунд уже открыт", `no_votes_for_game` → "За эту игру никто не голосовал", default → "Что-то пошло не так, попробуй ещё раз".
  - `renderAuthBox()` — signed out: button "Войти через Twitch"; signed in: avatar, name, badge "админ" if admin, "Выйти". Re-renders on `sb.auth.onAuthStateChange`.
- Produces (`js/rounds-core.js`, pure, exported): `roundState(round, session, myVote) => 'none' | 'open-guest' | 'open-voter' | 'closed' | 'done'`; `archiveMatch(name, archiveGames) => boolean` (normalizeTitle on `title` and each comma-separated `altTitles` entry).

- [ ] **Step 1: Write failing tests** for `roundState` (each of the 5 states; `done` wins over session) and `archiveMatch` (`'The Last of Us 1'` matches via altTitles; `'Atomic  heart'` matches; `'Doom'` doesn't), plus `pickEnv` (needs export guard in backend.js that skips client creation when `typeof window === 'undefined'`).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Manual check** (`npm run dev`, prod config temporarily allowed via `?env=prod` query override in `pickEnv`'s caller — add this override): "Войти через Twitch" → Twitch consent → back on site with tab «Выбор игры» open, avatar+name shown; `/#2026` year links still work; "Выйти" works.
- [ ] **Step 6: Commit** `feat: supabase client, twitch login, choose tab shell`

---

### Task 8: «Выбор игры» tab — rounds, search, voting, admin, history, wheel UI

**Files:**
- Create: `js/rounds.js`, `js/wheel.js`
- Modify: `css/style.css` (append section `/* ---------- выбор игры ---------- */`)

**Interfaces:**
- Consumes: `api.*`, `errorText`, `roundState`, `archiveMatch`, wheel-core functions, existing `esc`, `safeUrl`, `placeholderStyle`, `initials`, `plural`, modal markup classes (`modal-bg`, `modal`, `modal-body`, `close-x`), `state.data.games`.
- Produces: `renderChoose()` (global, called by `setTab`); `createWheel(canvas: HTMLCanvasElement, slices) => { draw(rotation), spinTo(index) => Promise<void> }` in `js/wheel.js`.

Behaviour (copy is fixed by the spec):
- Header: round title + status chip ("Приём игр открыт" / "Приём закрыт" / "Победитель выбран").
- `none`: "Сейчас приём игр закрыт" + history.
- `open-guest`: tally list + button "Войди через Twitch, чтобы предложить игру".
- `open-voter`: search input (placeholder "Найди игру…", debounce 300 ms, min 2 chars, shows "Ищу…"/"Ничего не нашлось"); result rows: cover (`t_cover_small` variant: replace `t_cover_big` in URL), name, year, platforms, badge "уже в архиве" if `archiveMatch`, button "Выбрать" or "Поддержать" if already in tally, disabled + "Отклонена" if rejected. Your pick is highlighted with "Изменить" (focus search) / "Отозвать".
- Tally list (all open/closed/done states): cover cards sorted by `vote_count desc, first_at asc`; shows "N голос(а/ов)" via `plural`, "предложил(а) <first_name>"; admins see "✕" → confirm "Отклонить игру?" → `rejectGame`.
- `closed`/`done`: wheel canvas (square, max 520 px, responsive) with fixed pointer at top; 0 games → "В раунде нет игр"; admins see "Крутить" (disabled while spinning). After landing → modal with winner cover/name, buttons "Записать результат" (`setWinner`, then re-render) and "Крутить ещё". `done`: wheel drawn already rotated to the winner, winner card highlighted.
- Admin panel (admins only): if no open round → title input + "Открыть приём игр"; if open → "Закрыть приём"; if closed (not done) → "Открыть снова".
- History: "Прошлые победители" — round title, `spun_at` date (`ru-RU`), winner cover + name.
- Any API error → `errorText` shown in an inline `.choose-error` line; vote errors also trigger a re-render (covers Review Focus #1).
- Wheel slice colors: alternate `rgba(var(--neon-rgb), .85/.35)` read via `getComputedStyle` so the theme applies; labels in `--pixel` font, truncated with "…" to fit radius; slices under 6° drawn without label. Animation 6 s with `easeOutCubic` via `requestAnimationFrame`.

- [ ] **Step 1: Implement `js/wheel.js`** and verify it standalone before any backend data exists: on the choose tab, in the browser console run `createWheel(canvas, buildSlices(sample)).spinTo(1)` with a 5-entry sample array; the pointer must land on slice 1, in both themes.
- [ ] **Step 2: Implement `js/rounds.js`** + CSS.
- [ ] **Step 3: Run** `npm test` → all PASS (no regressions).
- [ ] **Step 4: Manual check** of every state listed above happens in Task 9 against the dev project.
- [ ] **Step 5: Commit** `feat: game choice tab with search, voting, admin controls and wheel`

---

### Task 9: Dev project setup guide + end-to-end check (with the user)

**Files:**
- Create: `docs/DEV_SETUP.md`
- Modify: `js/backend.js` (`ENVS.dev` real values, supplied by the user)

`docs/DEV_SETUP.md` sections (Russian or English — follow the user's preference; default English since they write in English):
1. Prerequisites: Node, `npm install`.
2. Create dev Supabase project; copy URL + publishable key into `ENVS.dev`.
3. Auth: enable Twitch provider (same Twitch app ID/secret); in Twitch console add redirect `https://<dev-ref>.supabase.co/auth/v1/callback`; Site URL `http://localhost:8000`, redirect URLs `http://localhost:8000/**`, `http://127.0.0.1:8000/**`.
4. SQL Editor: run `supabase/schema.sql`, then `supabase/seed.sql`.
5. Edge Function: dashboard → Edge Functions → create `igdb-search`, paste `lib.ts` + `index.ts` (or `npx supabase functions deploy igdb-search --project-ref <ref>` after `npx supabase login`); secrets `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`.
6. Become admin: log in once on localhost, then run `insert into admins(user_id) select id from profiles where twitch_name = '<your twitch name>';`.
7. `npm run dev` → `http://localhost:8000/?tab=choose`.
8. Reset test data: run `supabase/reset.sql` (+ `seed.sql` again).
9. Production checklist: same steps 3–6 on project `wdoigvfdculiwzmuxyyj`, without seed; Site URL `https://levellaggames.github.io`.

- [ ] **Step 1: Write** `docs/DEV_SETUP.md`; commit `docs: dev and production setup guide`.
- [ ] **Step 2: User performs** steps 2–6 and hands over dev URL + publishable key; put them in `ENVS.dev`; commit.
- [ ] **Step 3: End-to-end check on localhost** (record pass/fail for each):
  - signed out: list of seeded round visible, sign-in prompt, no admin controls;
  - viewer (non-admin second Twitch account if available, else remove self from `admins` temporarily): search "hollow" returns covers; pick → appears in tally; change pick; withdraw; "уже в архиве" on "Atomic Heart";
  - admin: reject a game → its votes disappear; close round → search disappears for viewers; spin → lands on a slice matching the modal; "Записать результат" → round done, history shows it; open a new round → previously rejected game is pickable again;
  - both themes (pink/green) look right; mobile width ~380 px usable;
  - archive tabs, search, year hash links unchanged.
- [ ] **Step 4: Commit** any fixes found.

---

## Self-review notes

- Spec coverage: roles/admins (T2–3, T7–8), rounds lifecycle (T3, T8), one pick per round + change/withdraw (T2), backing via same game (T2 PK + tally T3), rejections (T3), IGDB proxy + unforgeable games (T4, T2 no client writes), wheel weighted (T6, T8), history (T7–8), archive badge (T7–8), OAuth/hash interplay (T7), dev env A (T1, T5, T9), prod checklist (T9). Non-goals untouched.
- Deliberate deviation for testability: `?env=prod` override on localhost (T7) so login can be tried before the dev project exists.
