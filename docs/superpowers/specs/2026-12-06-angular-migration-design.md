# Migrate the frontend to Angular — design

Date: 2026-12-06

## Intent

Today the site is ~1,200 lines of plain JS in 8 files, loaded as ordered `<script>` tags that share
globals (`state`, `api`, `esc`, `renderChoose`…). Every view builds an HTML string, assigns it to
`innerHTML` and re-binds its event listeners. Pure logic is made testable through a browser-global /
`require` dual-export hack.

The site is about to grow (see Roadmap). Building those features on the current structure would keep
multiplying globals and hand-written re-render code. The owner knows Angular well, so the frontend
moves to Angular first, with **no change in features, look or behaviour**, and every later feature is
built once, in the new structure.

## Roadmap (context only — not part of this project)

These are later, separate projects. This one should leave room for them, not build them:

1. **Routing** — real, shareable URLs for tabs, years, filters, a game, a round. URL shape (e.g.
   `#/…` vs paths) and the Supabase PKCE login switch are decided in that project.
2. **Archive to Supabase + Streamer role** — completed games and site settings move from `data.json`
   into tables; a new *streamer* role (between viewer and admin) adds games from the UI.
3. **Elimination wheel** — each spin removes one game, the last one wins; multi-step, survives reloads.
4. **Channel points** — voting/suggesting costs Twitch channel points. Twitch does not let a website
   spend points; it needs custom rewards redeemed on Twitch plus an EventSub webhook into a Supabase
   function. Server-side work.

## Goals

- The frontend is an Angular app (current stable Angular, standalone components, signals,
  zoneless, new control flow), written in TypeScript.
- Visual and behavioural parity with the current site: archive (years, filters, search, card/table
  view, game modal), stats, about, the "Выбор игры" tab (rounds, IGDB search, voting, tally, wheel,
  admin controls, history, winner modal), Twitch auth box, theme.
- **The current URL states are removed** (owner's decision; they come back, redesigned, in the
  Routing project): `#2024` no longer selects a year, `?tab=` no longer opens a tab, the bare-`#`
  cleanup goes. The site always opens on the archive tab, all years.
- Signing in with Twitch still lands the user back on the tab they started from (today that is
  "Выбор игры", via `?tab=choose`). Instead of the URL, the app stores the current tab in
  `sessionStorage` right before the redirect and restores it once on return; the redirect target is the
  plain site URL (`location.origin + location.pathname`).
- A cancelled/failed Twitch login (`error=` in query or hash) is handled as today: `access_denied` is
  silent, anything else shows the alert, and the error parameters are removed from the URL.
- Supabase and IGDB access live in injectable services; components never call `supabase-js` directly.
- Pure logic (`common`, `rounds-core`, `wheel-core`, `pickEnv`/`errorText`/`requireRows`) becomes
  framework-free TypeScript modules with their existing tests ported.
- A GitHub Actions workflow tests, builds and deploys to GitHub Pages on push to `main`.
- Local dev with one command, on the dev/test Supabase project by default, prod on request.

## Non-goals

- New features of any kind, including everything in the Roadmap.
- Introducing the Angular Router or any URL-based state. (Tabs are components switched by a signal;
  see Architecture. The router comes in the Routing project.)
- Switching Supabase auth to PKCE (stays implicit flow, `detectSessionInUrl: true`, as today).
- Any change to `supabase/` (schema, seed, reset, the `igdb-search` edge function) other than what is
  listed under Constraints for the deploy origin.
- Moving `data.json` into the database.
- Redesign. CSS is carried over, not rewritten.

## Anti-goals

- The live site showing the dev/test Supabase project. Only localhost may ever use dev (current
  `pickEnv` rule) — this must stay true, not just "prod build uses prod".
- Supabase service_role key, Twitch client secret or IGDB secret in the repo or the bundle (only the
  publishable keys already in `backend.js` may ship).
- Any user-visible regression on the live site, including Twitch login, voting, admin actions and the
  wheel. If parity cannot be reached for something, stop and ask rather than ship it different.
- A deploy that silently breaks: tests must gate the deploy.

## Constraints

- **Hosting:** GitHub Pages, free, static. A build step in GitHub Actions is fine. The Pages source
  must be switched to "GitHub Actions" in repo settings once (manual step for the owner — document it).
- **The live site is a project page under a subpath:** `https://levellagg.github.io/levellaggames.github.io/`.
  The production build must use base href `/levellaggames.github.io/`. Supabase Auth's Site URL and
  Redirect URLs already point there (see `docs/DEV_SETUP.md`). The Twitch redirect is built from
  `location.origin + location.pathname`, which keeps working under the subpath.
- **Asset paths:** `data.json` stores covers as `/uploads/…`; the current `safeUrl()` already turns
  that into the relative `uploads/…`, so porting `safeUrl()` as-is keeps covers working under the
  subpath. `data.json` is fetched relative to the base href too, as today.
- **Local dev port stays 8000** (`ng serve --port 8000`, set in `angular.json`): `http://localhost:8000`
  is in the Supabase Redirect URLs, the Twitch setup, and the `igdb-search` CORS allow-list.
- **IGDB CORS origin:** the uncommitted change in `supabase/functions/igdb-search/lib.ts` (allowed
  origin `https://levellagg.github.io`) and its test, plus the uncommitted `backend.js` login-error
  alert, are committed before the migration starts. The `backend.js` change is then ported into the
  Angular auth code like everything else. The prod function is already redeployed with that origin
  (confirmed by the owner).
- **Nothing outside this repo depends on it.** Code comments mentioning an "admin panel" / "админка"
  (in `app.js`, `common.js`) are stale and not the owner's; ignore them (don't port those comments; UI
  copy is still carried over verbatim). `data.json` stays a hand-edited file in the repo until the Archive-to-Supabase
  project; moving it (and `uploads/`) into `public/` is fine.
- **Language:** UI copy stays Russian, verbatim. Code comments in English.
- **Secrets/config:** the two Supabase projects (prod `ybsuxeviicgghipazycu`, dev `wdoigvfdculiwzmuxyyj`)
  and their publishable keys are already public in `js/backend.js`; they move into the app's
  environment config unchanged.

## Approaches considered

All options build with Vite/esbuild and deploy through a GitHub Action.

| Option | For | Against |
|---|---|---|
| **Angular** (picked) | Owner knows it very well, so is productive immediately and can review at full speed. DI services fit the Supabase/auth/rounds split and the coming roles. Router and guards ready for the Routing and Streamer projects. Signals map onto the current `state` object. | Somewhat bigger baseline bundle and more concepts than Vue — irrelevant for the owner. |
| Vue 3 + Vue Router | Templates closest to the current HTML strings; small. | Owner would learn it alongside; no benefit that outweighs that. |
| SvelteKit (static) | Least code. | Half of it is server features Pages can't run; less familiar. |
| React + React Router | Largest ecosystem. | Bigger rewrite of templates (JSX), more assembly for the same result. |

Ruled out: Next.js (expects a server), Astro (content sites; this is an interactive app).

Separately, the owner chose to **migrate first and decide URL design afterwards**, so this project
removes today's partial URL states (`#YYYY`, `?tab=`) and does not use the Angular Router. Fragment
routing (`/#/…`, Angular's `withHashLocation()`) was discussed as the likely fit for Pages but is not
decided.

## Architecture (decided)

**Workspace:** Angular CLI workspace at the repo root, replacing `index.html`, `js/`, `css/`,
`scripts/dev-server.mjs` and the vendored `js/vendor/supabase.js`. `supabase/` stays where it is.
`data.json` and `uploads/` move into the static assets folder (`public/`) so they deploy unchanged.

**Supabase client:** `@supabase/supabase-js` from npm (same major, v2), replacing the vendored UMD.

**Environment selection:** two build/serve configurations, `development` (dev project) and
`production` (prod project). On top of that, the runtime `pickEnv(hostname, requested)` rule is kept:
dev is used only when the hostname is `localhost`/`127.0.0.1` **and** the configuration asks for dev.
Scripts: `npm start` → localhost:8000 on dev; `npm run start:prod` → localhost:8000 on prod;
`npm run build` → production build with the subpath base href.

**Services (injectable, `providedIn: 'root'`):**
- `SupabaseService` — owns the single client (`persistSession`, `autoRefreshToken`, `detectSessionInUrl`).
- `AuthService` — session as a signal, `isAdmin` and profile signals, `signIn()` (Twitch, redirect to
  the plain site URL, after saving the current tab to `sessionStorage`), `signOut()`, the `error=` query/hash handling on startup, and the
  `onAuthStateChange` subscription (keep the "defer Supabase calls out of the callback" rule).
- `RoundsService` — `currentRound`, `tally`, `rejectedIds`, `myVote`, `vote`, `withdraw`, `search`,
  `history`, and the admin RPCs — the current `api` object, method for method, same queries.
- `ArchiveService` — loads `data.json` and exposes settings and games as signals. It is the only place
  that knows the archive comes from a file, so the Archive-to-Supabase project swaps only this.

**Components (standalone):** app shell (hero, nav tabs, search box, footer, theme), auth box,
archive (years, filters, result info, card list, table), game modal, stats, about, and choose
(admin panel, my pick, search with results, tally, wheel, history, winner modal). Shared presentation
helpers (`coverHtml`, `periodText`, `plural`, status labels…) become pipes or small components.

**Tab switching:** a `tab` signal in the shell switches between the four views; the year, filters,
search and card/table view are signals too (card/table still persisted in `localStorage` as `view`, as
today). Nothing is read from or written to the URL except the Twitch `error=` cleanup. The `/` (focus
search) and `Escape` (close modal) keyboard shortcuts are kept.

**Wheel:** the canvas wheel keeps its current drawing and spin code (`wheel.js` + `wheel-core.js`),
wrapped in a component that owns the canvas, the `ResizeObserver` and cleanup on destroy. Theme colours
still come from CSS variables.

**HTML safety:** Angular's template binding replaces `esc()`. `safeUrl()` stays for user-supplied
URLs (covers, links, avatars). No `innerHTML` with untrusted data.

**Styles:** SCSS is the project's style language (workspace created with `--style=scss`, so component
styles are `.scss`). `css/style.css` is renamed to the global `src/styles.scss` **unchanged** — no
conversion to SCSS features in this project. Theme colours and fonts stay CSS custom properties
(the theme switches at runtime; SCSS variables are build-time only). It stays the global stylesheet; class names and the `theme-*` class on
`<html>` (set before first paint from `localStorage`, as the inline script in `index.html` does today)
stay the same, so the CSS works unchanged. Component-scoped styles are optional, not required.

**Tests (owner's decision: minimal — tests are a burden in this hobby project except where they
guard security):**
- Database tests (`tests/db-*.test.mjs`, pglite) and `tests/igdb-lib.test.mjs`: unchanged.
- The existing logic tests (`common`, `rounds-core`, `wheel-core`, `backend`'s `pickEnv` / `errorText` /
  `requireRows`) are ported one-to-one to the new framework-free TS modules, still on `node --test`
  — one test runner, no Vitest/Karma. They serve as a parity check for the port. How `node --test`
  loads the TS modules (Node's built-in type stripping or a loader such as `tsx`) is the builder's call.
- No new tests in this project, and no component/UI tests. UI parity is checked manually against the
  checklist. Remove the test scaffolding the Angular CLI generates (spec files, test builder) if it
  isn't used.
- `npm test` runs all of the above and gates the deploy.
- Going forward, tests are written only when the database rules (schema/RLS/RPCs) change.

**Deploy:** `.github/workflows/deploy.yml` on push to `main` (and manual dispatch): `npm ci`, `npm test`,
production build, upload the browser output as the Pages artifact, deploy with the official Pages
actions. `docs/DEV_SETUP.md` is updated for the new commands and the one-time Pages settings switch.

## Left to the builder

- Exact component/folder breakdown below the list above, and file naming.
- Whether presentation helpers become pipes, functions or components.
- Signals vs RxJS inside services (signals preferred for state exposed to components).
- How much of the CSS, if any, moves into component styles.
- Whether to add a few component tests beyond the ported logic tests.
- Order of work, as long as the live site keeps working on `main` until the Angular app reaches parity
  (e.g. build on a branch; the deploy workflow lands with or after parity).

## Cutover (decided)

- All work happens on a branch; `main` keeps serving the old site from the branch-based Pages source.
- Parity is checked on localhost against the **dev** project (full `docs/DEV_SETUP.md` checklist).
- Cutover: the owner merges and switches the Pages source to "GitHub Actions" within the same few
  minutes. A few minutes of live risk without a staging copy is accepted.
- Right after, the live site is checked against **prod**, the full checklist including admin actions
  (open/close/reopen/reject/spin/record winner). The owner accepts the resulting rows in prod and cleans
  them up by hand; no cleanup SQL is required from the plan.
- Rollback if something is broken: revert the merge and switch the Pages source back to the branch.

## Done when

- Every current feature works the same on localhost (dev project) and on the deployed Pages site (prod),
  checked against the end-to-end checklist in `docs/DEV_SETUP.md`, including Twitch login/logout,
  voting, admin open/close/reopen/reject/spin, history and the theme.
- Twitch login returns to the tab it started from; `#2024` / `?tab=` are ignored (they simply open
  the archive). `docs/DEV_SETUP.md` no longer tells people to open `?tab=choose`.
- `npm test` passes locally and gates the deploy in GitHub Actions.
- No `index.html`/`js/`/`css/` leftovers of the old site remain.
