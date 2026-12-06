# Game suggestion rounds + spinning wheel — design

Date: 2026-12-05

## Intent

The site is a static archive of games the streamer has played (GitHub Pages, all data from `data.json`).
We want viewers to take part in choosing the next game:

1. Viewers sign in on the website **with Twitch**.
2. During an open **suggestion round**, each viewer picks **one game** from a big external games database (with cover art).
3. When the round is over, an **admin spins a wheel** on the site that picks the winner from that round's games.

No Twitch chat / bot / channel-points integration — everything happens on the website.

## Goals

- Twitch login on the site; two roles: **viewer** and **admin** (all accounts are Twitch accounts).
- Rounds: admin opens a round → viewers can suggest → admin closes it → suggesting UI disappears → admin spins the wheel → winner is saved to the round.
- One pick per Twitch user per round; every new round everyone picks again.
- Viewers search an external game catalog (IGDB) with cover thumbnails and pick a game — no free-text titles.
- The wheel and the round's list (games, covers, how many people backed each) are visible to everyone; only admins see admin controls.
- History of past rounds and their winners.

## Non-goals

- Moving the games archive (`data.json`) into the database; the archive and its existing local admin tool stay as they are.
- Automatically adding the winner to `data.json` (stays manual).
- Twitch chat commands, bots, OBS overlays.
- Real-time sync of the spin animation to viewers' browsers (they see the result after refresh; the stream itself shows the admin's screen).
- An admin-management UI (admins are added via SQL for now).

## Anti-goals

- Twitch client secret or Supabase service_role key ever appearing in the repo or the page.
- Viewers being able to forge game data (name/cover) or vote as someone else, or vote twice in a round.
- Viewers being able to open/close rounds, reject games, or set a winner.
- Breaking the existing archive pages, theme, or plain-static GitHub Pages deploy (no build step).

## Constraints

- Hosting: GitHub Pages, plain HTML/CSS/vanilla JS. Existing code: `index.html`, `js/common.js`, `js/app.js`, `css/style.css`.
- UI language: Russian.
- Visual style: existing neon/pixel theme (`--neon`, `--neon-rgb`, `--pixel` font, pink/green via `theme-*` class). New UI must use these variables.
- Supabase project `wdoigvfdculiwzmuxyyj` (`https://wdoigvfdculiwzmuxyyj.supabase.co`), publishable key `sb_publishable_O0CdY24VGgaW7rfXKecaAg_XmZwEbaV` (frontend-safe). Twitch auth provider already enabled; Site URL + redirect URLs configured.
- Supabase free tier (pauses after ~1 week idle — acceptable).

## Approaches considered

**Backend**

| Approach | Trade-off | Decision |
|---|---|---|
| **Supabase** (Postgres + Auth with Twitch provider + Edge Functions; page talks to it via supabase-js; RLS for permissions) | Least code, nothing to host; third-party dependency, free project pauses when idle | **Chosen by the user** |
| Cloudflare Workers + D1 | Full control; hand-written OAuth/sessions/API | Rejected |
| Firebase / own VPS | No Twitch login built in / ops burden, leaves GitHub Pages | Dropped |

**Game catalog** (assistant's call; user asked for "an external source, ideally with preview images")

| Source | Trade-off | Decision |
|---|---|---|
| **IGDB** (owned by Twitch) | Huge catalog, cover art, year, platforms; authenticates with the **already-registered Twitch app** client id/secret; needs a server-side proxy (secret + no browser CORS) | **Chosen** |
| Twitch Helix category search | Same credentials, has box art; thinner metadata, includes non-game categories | Fallback only |
| RAWG | Browser-callable with key; key exposed in page, separate account, attribution required | Not chosen |

## Decided by the user

- Backend: Supabase. Login: Twitch, on the website only.
- Roles: admin and viewer. Only logged-in users can pick games. Admins spin the wheel.
- Suggestions happen in **rounds**; when a round is closed, the suggest UI is not shown.
- **One game per Twitch user per round**; each new round, everyone can pick again.
- Games are picked from an **external database**; **any** game in it can be picked (not an admin-curated list).

## Design

### Data model (Postgres, `public` schema)

**`profiles`** — `id uuid pk references auth.users on delete cascade`, `twitch_name text`, `avatar_url text`, `updated_at`. Filled by a trigger on `auth.users` insert/update from `raw_user_meta_data` (never written by the client).

**`admins`** — `user_id uuid pk references auth.users`, `added_at`. Function `is_admin()` = `exists (select 1 from admins where user_id = auth.uid())` (security definer, stable). First admin is added by the user via one SQL line after their first login (doc/README gives the exact query, looking up the user by Twitch name in `profiles`).

**`games`** — local cache of IGDB games: `igdb_id bigint pk`, `name text`, `cover_url text`, `release_year int`, `platforms text[]`, `fetched_at`. **Only written by the Edge Function** (service role). This is what makes game data unforgeable: votes can only reference games that came from IGDB.

**`rounds`** — `id bigserial pk`, `title text` (optional, e.g. "Декабрь 2026"), `status text` (`open` / `closed` / `done`), `opened_at`, `closed_at`, `winner_igdb_id bigint references games`, `spun_at`, `created_by uuid`.
- Partial unique index: at most one round with `status = 'open'`.

**`votes`** — `round_id references rounds on delete cascade`, `user_id references auth.users on delete cascade` (default `auth.uid()`), `igdb_id references games`, `created_at`, **PK `(round_id, user_id)`** → one pick per user per round.
- Picking a game someone else already picked simply adds another vote for it ("backing").
- While the round is open a user may **change** their pick (upsert) or **withdraw** it (delete). *(assistant's call)*

**`round_rejections`** — `(round_id, igdb_id)` pk, `rejected_by`, `created_at`. A rejected game can't be picked again in that round; rejecting deletes its votes, which frees those users to pick something else. *(assistant's call)*

**View `round_tally`** (security_invoker): per round + game → `vote_count`, game name/cover/year, and the first voter's `twitch_name`/`avatar_url` ("предложил(а)…"). Used by the list and the wheel.

### Permissions (RLS)

- Everyone (incl. anonymous) can **read** `profiles` (name/avatar only), `games`, `rounds`, `votes`, `round_rejections`, `round_tally`.
- `votes` insert/update/delete: authenticated, `user_id = auth.uid()`, round is `open`, game not rejected in that round.
- `rounds`, `round_rejections`, `admins`: writes only through admin RPCs (`security definer`, each checks `is_admin()`):
  - `open_round(title)` — fails if one is already open.
  - `close_round(id)`, `reopen_round(id)` (only if not `done`).
  - `reject_game(round_id, igdb_id)`.
  - `set_round_winner(round_id, igdb_id)` — round must be `closed`, game must have votes in it; sets `done`, `spun_at`.
- `games`: no client writes at all.

All SQL lives in `supabase/schema.sql` (idempotent: `if not exists`, `create or replace`, `drop policy if exists`) for the user to paste into the SQL Editor.

### Edge Function `igdb-search`

- Deno function in `supabase/functions/igdb-search/index.ts`, called from the page with the user's session (the function itself validates the bearer token with `auth.getUser` → only logged-in users can search, which limits abuse; gateway JWT verification is off because it can reject the new `sb_publishable_` keys).
- Input: `{ q }` (min 2 chars). Output: up to ~20 games `{ igdb_id, name, cover_url, release_year, platforms }`.
- Gets an IGDB app token via Twitch `client_credentials` using secrets `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET` (set in Supabase → Edge Functions → Secrets); caches the token in memory until expiry.
- Queries IGDB `/v4/games` with `search`, filtering to main games (no DLC/bundles/editions — exact field is `game_type` in current IGDB, builder to verify), fields: name, cover.image_id, first_release_date, platforms.abbreviation.
- Cover URL: `https://images.igdb.com/igdb/image/upload/t_cover_big/{image_id}.jpg` (thumbnail size `t_cover_small` for search results).
- **Upserts every returned game into `games`** (service role), so a subsequent vote can reference it.
- Returns CORS headers for the site origin(s) and localhost.
- Deployment: via the Supabase dashboard function editor or the Supabase CLI — the plan must give the user step-by-step instructions for one of them.

### Frontend

- supabase-js v2 from a CDN as a UMD `<script>` (no build step). New `js/supabase.js`: client + helpers (session, signIn/signOut, isAdmin, current round, tally, my vote, search, vote/withdraw, admin RPCs).
- Sign-in: `signInWithOAuth({ provider: 'twitch', options: { redirectTo: location.origin + location.pathname } })`. Nav shows "Войти через Twitch" or avatar + name + "Выйти" (+ an "админ" badge for admins).
- **OAuth return must be handled before `app.js` reads `location.hash` as a year (`/#2024`)**; clean the URL afterwards.
- New tab **«Выбор игры»** (wired into existing `setTab()`), with states:
  - **No open round, no result yet** → "Сейчас приём игр закрыт" + last winners.
  - **Round open** →
    - signed out: list + "Войди через Twitch, чтобы предложить игру";
    - signed in: search box (debounced ~300 ms) → results with cover, name, year, platforms; picking one = your vote. Your current pick is highlighted with "Изменить" / "Отозвать". Picking an already-listed game shows it as "поддержать".
    - If a game's normalized name matches an archive game (`title`/`altTitles` in `data.json`, normalization shared in `js/common.js`), show a badge "уже в архиве" — warning only.
    - Below: the round's games as cover cards sorted by vote count, showing backers count and who suggested it first.
  - **Round closed** → no search; list + wheel.
  - **Round done** → winner highlighted, wheel shows landed state.
- **Wheel** (canvas, inside the same tab):
  - Slices = games in the current closed round, **weighted by vote count** (assistant's call; equal slices is a one-line change).
  - Only admins see "Крутить". Winner chosen first (weighted random via `crypto.getRandomValues`), then ~6 s ease-out animation landing under a fixed pointer; slice colors from the theme neon variable; labels truncated, tiny slices may omit labels; cover of the winner shown in the result modal.
  - Result modal (reuse existing modal styles): "Записать результат" → `set_round_winner`; "Крутить ещё" closes without saving.
- **Admin panel** (inside the tab, admins only): open round (optional title), close / reopen round, reject a game (✕ on its card, with confirm).
- **История**: past `done` rounds with title, date, winner cover + name.
- New code in new files (`js/supabase.js`, `js/rounds.js`, `js/wheel.js`), CSS appended to `css/style.css`; `index.html`/`app.js` touched only for the tab, nav login area and script tags.
- Errors (not signed in, round closed, game rejected, network) shown as short Russian messages.

### Local development environment (user's choice: option A)

User wants a local environment to try how the feature looks and feels. Machine has Node 26; no Docker, no Python.

- `package.json` with `npm run dev` → small Node static server (no extra framework needed; a zero-dependency script or `npx serve`) on `http://localhost:8000`.
- **Separate free Supabase project for dev.** `js/supabase.js` picks the project by hostname: `localhost` / `127.0.0.1` → dev project, anything else → production (`wdoigvfdculiwzmuxyyj`). Both URLs + publishable keys live in one small config object.
- Dev project setup mirrors production: Twitch provider enabled (same Twitch app; add the dev project's `/auth/v1/callback` URL as an extra OAuth redirect in the Twitch console), Site URL `http://localhost:8000`, same `schema.sql`, same Edge Function + secrets.
- `supabase/seed.sql`: creates ~8 fake viewer users (+ profiles with names/avatars), a handful of `games` rows (real IGDB ids/covers), one open round with votes spread unevenly, and one past `done` round — so list, wheel and history look full immediately. `supabase/reset.sql` wipes rounds/votes/rejections/fake users. Both pasted into the dev project's SQL Editor.
- The plan must give the user step-by-step setup instructions for the dev project (create project, auth provider, redirect URLs, run SQL, deploy function, set secrets, make self admin) — in a `docs/DEV_SETUP.md`.
- Mock/demo mode (no backend) and local Docker Supabase were considered and not chosen.

## Calls made by the assistant (correctable)

- IGDB as the game catalog, proxied by a Supabase Edge Function, reusing the Twitch app credentials.
- Picking an already-picked game = backing it; wheel slices weighted by number of backers.
- Users can change or withdraw their pick while the round is open.
- Rejecting a game removes its votes (users can pick again) and blocks it for that round only; past winners can be picked again in later rounds.
- Only one open round at a time; a closed (not yet spun) round can be reopened.
- Everyone can view the round list, wheel and history; only signed-in users search/pick; only admins manage rounds and spin.
- Admins added by SQL for now.

## Left to the builder

- Exact Twitch metadata field names for display name / avatar (verify after a real login).
- Exact IGDB filter fields for "main games only"; whether to add `alternative_names` to help Russian-language searches.
- Wheel drawing details, responsive layout, animation easing.
- File/function names beyond those above; refetch vs local state patching.
