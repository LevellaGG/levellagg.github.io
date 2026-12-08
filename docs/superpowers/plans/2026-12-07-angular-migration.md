# Angular Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the existing static site as an Angular app with identical look and behaviour (minus the removed URL states), deployed to GitHub Pages by a GitHub Action.

**Architecture:** Angular CLI workspace at the repo root. Framework-free logic lives in `src/app/core/*.ts` (tested with `node --test`); Supabase/IGDB/archive access lives in root-provided services exposing signals; standalone components render each area with templates bound to those signals. No router: a `tab` signal switches views.

**Tech Stack:** Angular (current stable CLI, standalone, signals, zoneless, `@if/@for`), RxJS, TypeScript, SCSS, `@supabase/supabase-js` v2 from npm, Node's built-in test runner, GitHub Actions + Pages.

**Spec:** `docs/superpowers/specs/2026-12-06-angular-migration-design.md`

## Global Constraints

- UI copy is carried over **verbatim** (Russian), including `title`/`aria-label`/placeholder texts. Code comments in English. Stale "admin panel" comments are not ported.
- CSS class names and DOM structure that `style.css` targets are kept, so the stylesheet works unchanged.
- `src/styles.scss` = `css/style.css` renamed, content unchanged. Theme colours stay CSS custom properties.
- Prod Supabase `https://ybsuxeviicgghipazycu.supabase.co` / `sb_publishable_6MnDn9uP9UtZslY1TvKOcw_HTcY88MF`; dev `https://wdoigvfdculiwzmuxyyj.supabase.co` / `sb_publishable_O0CdY24VGgaW7rfXKecaAg_XmZwEbaV`. No other keys anywhere.
- Dev may only be used when hostname is `localhost`/`127.0.0.1` **and** the build config requests dev (`pickEnv`).
- Production base href: `/levellaggames.github.io/`. Local dev: `http://localhost:8000`, base href `/`.
- No Angular Router, no URL-based state. Only the Twitch `error=` cleanup touches the URL.
- No new tests, no component tests, no Vitest/Karma; remove CLI test scaffolding. `npm test` = `node --test tests/`.
- **Async style (owner's preference): RxJS first, signals for state, Promises avoided.** Every async service method returns an `Observable` (wrap supabase-js calls with `defer(() => from(...))` so they are lazy; `HttpClient` for `data.json`). Event sources (auth changes, search input, reload triggers, keyboard) are Observables. State that templates read is exposed as signals (`signal`/`computed`, `toSignal` where a stream feeds it). Use operators for the concurrency rules instead of hand-written counters: `switchMap` for "latest wins", `debounceTime` for debouncing, `exhaustMap` or the `busy` signal for "ignore while in flight", `takeUntilDestroyed` for cleanup. `async/await`/Promises only at a boundary with no Observable option (e.g. `document.fonts.ready`), converted with `from()` right there.
- No `providedIn` on any service: every injectable is `@Injectable()` and provided explicitly (app-wide ones in `app.config.ts` `providers`).
- No accessibility work (owner's decision): existing `aria-*`/`role` attributes are copied along with the markup as-is; nothing new is added or audited.
- No `[innerHTML]` with data. Links/covers/avatars go through the ported `safeUrl()`.
- `supabase/` is not changed (except committing the pending `igdb-search` change in Task 1).

## Review Focus

Per the owner's testing decision these are pinned by **manual checks** in the owning task, not automated tests:

1. **Live site on the wrong Supabase project / wrong base path** — the production build must call prod and load `data.json`, covers and fonts under `/levellaggames.github.io/`. Check in Task 8 by serving `dist` under that subpath.
2. **Twitch login round-trip** — returns to the tab the user started on; `error=access_denied` is silent; other errors alert `Не удалось войти через Twitch: …`; `error*` params vanish from the URL. Check in Task 3/6.
3. **Concurrency in the choose tab** — double clicks while a request is in flight, sign-in/out during a spin, a slow search response arriving after a newer one: buttons lock, the reload is deferred until the spin ends, stale results are dropped. Check in Task 6/7.
4. **Hostile or odd data** — a game title containing `<b>`/quotes renders as text; a link `javascript:…` is not clickable; missing cover shows the placeholder with initials; a round with zero games shows `В раунде нет игр`; an empty archive shows the empty state. Check in Task 5/6.
5. **Theme** — no pink flash for green-theme users on load (pre-paint script), canvas wheel picks up theme colours. Check in Task 4/7.

---

## File Structure

```
angular.json, tsconfig*.json, package.json      workspace config (Task 1)
public/data.json, public/uploads/*              moved from repo root (Task 1)
src/index.html                                  shell HTML + theme pre-paint script (Task 4)
src/main.ts                                     bootstrapApplication (Task 1)
src/styles.scss                                 = css/style.css (Task 4)
src/environments/environment.ts                 { requestedEnv: 'prod' }      (Task 1)
src/environments/environment.development.ts     { requestedEnv: 'dev' }       (Task 1)
src/app/core/        (pure TS, no Angular imports, Node-testable)  (Task 2)
  text.ts            esc-free text helpers: normalize, normalizeTitle, plural, initials, hashHue,
                     placeholderStyle, safeUrl, linkSource, periodText, startKey, STATUS, MONTHS_SHORT
  env.ts             ENVS, pickEnv
  errors.ts          GENERIC_ERROR, errorText, requireRows
  rounds-core.ts     roundState, archiveMatch, sortTally, thumbUrl, searchAction, adminAction
  wheel-core.ts      buildSlices, pickWeighted, secureRandom, sliceAtPointer, targetRotation,
                     easeOutCubic, sliceAlpha, wheelMod
  archive-core.ts    filterGames, numberingByYear, chrono, groupByYear, archiveStats, tagCounts
  types.ts           Game, Settings, ArchiveData, Round, TallyRow, SearchGame, HistoryEntry
src/app/services/                                (Task 3)
  supabase.service.ts, auth.service.ts, rounds.service.ts, archive.service.ts, view-state.service.ts
src/app/shared/cover.component.ts                (Task 4)
src/app/shell/app.component.{ts,html}            (Task 4)
src/app/auth-box/auth-box.component.ts           (Task 4)
src/app/about/about.component.ts                 (Task 4)
src/app/archive/  archive, year-bar, filter-bar, game-card, games-table, game-modal components (Task 5)
src/app/stats/stats.component.{ts,html}          (Task 5)
src/app/choose/   choose.store.ts, choose, admin-panel, my-pick, game-search, tally, history (Task 6)
src/app/choose/   wheel.component.ts (+ wheel-canvas.ts = ported createWheel), winner-modal (Task 7)
tests/common.test.mjs, rounds-core.test.mjs, wheel-core.test.mjs   imports repointed (Task 2)
.github/workflows/deploy.yml                     (Task 8)
docs/DEV_SETUP.md                                updated (Task 8)
removed in Task 8: index.html, js/, css/, scripts/
```

Verification convention for UI tasks: run `npm start` (Angular, :8000, dev project) and, for side-by-side comparison, the old site with `PORT=8001 node scripts/dev-server.mjs` (login won't work on 8001 — it isn't in the redirect list — but everything else renders). Both must look identical at desktop width and ~380 px.

---

### Task 1: Workspace scaffold and environments

**Files:**
- Create: `angular.json`, `tsconfig.json`, `tsconfig.app.json`, `src/main.ts`, `src/app/app.config.ts`, `src/environments/environment.ts`, `src/environments/environment.development.ts`
- Modify: `package.json`, `.gitignore`
- Move: `data.json` → `public/data.json`, `uploads/` → `public/uploads/` (`git mv`)

**Interfaces:**
- Produces: `environment.requestedEnv: 'dev' | 'prod'`; npm scripts `start`, `start:prod`, `build`, `test`; build configurations `production`, `development`, `development-prod`.

- [ ] **Step 1: Commit the pending owner changes** (`js/backend.js`, `supabase/functions/igdb-search/lib.ts`, `tests/igdb-lib.test.mjs`) as one commit: `Allow levellagg.github.io origin; alert on failed Twitch login`. Run `npm test` first — expected: all pass.
- [ ] **Step 2: Generate a workspace in a scratch dir** with the latest CLI: `npx @angular/cli@latest new levellag-site --directory=.ng-tmp --style=scss --routing=false --ssr=false --skip-git --skip-tests --skip-install` (add `--zoneless` if the CLI version still offers it; it must end up zoneless).
- [ ] **Step 3: Move the generated files to the repo root** (`angular.json`, `tsconfig*.json`, `src/`, `public/`), merge `package.json` (keep `"private": true`, the `@electric-sql/pglite` devDependency, add the CLI's deps plus `@supabase/supabase-js@^2`), merge `.gitignore` (add `/dist`, `/.angular`), delete `.ng-tmp`. Remove any test builder/target and `*.spec.ts` left in `angular.json`/`src`.
- [ ] **Step 4: Configure `angular.json`**: serve port `8000`, host `127.0.0.1`; build configurations — `production` (default for `build`, `baseHref: "/levellaggames.github.io/"`, optimisation on), `development` (fileReplacement → `environment.development.ts`), `development-prod` (dev build options, no fileReplacement); serve configurations `development` (default) and `development-prod` mapping to them. `public/` is the asset input (CLI default).
- [ ] **Step 5: Scripts in `package.json`**: `"start": "ng serve"`, `"start:prod": "ng serve --configuration=development-prod"`, `"build": "ng build"`, `"test": "node --test tests/"`. Keep `dev`/`dev:prod` (old site) until Task 8.
- [ ] **Step 6: `git mv data.json public/data.json` and `git mv uploads public/uploads`.** The old site breaks on `npm run dev` after this; for side-by-side runs in later tasks, start it with a temporary copy: `cp public/data.json data.json && cp -r public/uploads uploads` (untracked, not committed; add both to `.gitignore` until Task 8).
- [ ] **Step 7: Verify.** `npm install`, `npm run build` → succeeds, output in `dist/levellag-site/browser/` containing `data.json` and `uploads/`. `npm start` → default app at http://localhost:8000. `npm test` → all pass.
- [ ] **Step 8: Commit** — `Scaffold Angular workspace`.

### Task 2: Pure core modules with ported tests

**Files:**
- Create: `src/app/core/{types,text,env,errors,rounds-core,wheel-core,archive-core}.ts`
- Modify: `tests/common.test.mjs`, `tests/rounds-core.test.mjs`, `tests/wheel-core.test.mjs`, `tsconfig.json`

**Interfaces:**
- Produces (all named ESM exports, same names/behaviour as the JS originals in `js/common.js`, `js/backend.js`, `js/rounds-core.js`, `js/wheel-core.js`, `js/app.js`):
  - `text.ts`: `STATUS: Record<GameStatus,string>`, `MONTHS_SHORT`, `normalize(s)`, `normalizeTitle(s)`, `plural(n, one, few, many)`, `initials(title)`, `hashHue(str)`, `placeholderStyle(title): string`, `safeUrl(u): string`, `linkSource(url, label?) → {cls,name}`, `periodText(g: Game)`, `startKey(g)`
  - `env.ts`: `ENVS: Record<'prod'|'dev',{url,key}>`, `pickEnv(hostname, requested) → 'prod'|'dev'`
  - `errors.ts`: `GENERIC_ERROR`, `errorText(err: unknown): string`, `requireRows<T>(rows: T[]|null): T[]`
  - `rounds-core.ts`: `roundState`, `archiveMatch`, `sortTally`, `thumbUrl`, `searchAction`, `adminAction`
  - `wheel-core.ts`: `buildSlices`, `pickWeighted`, `secureRandom`, `sliceAtPointer`, `targetRotation`, `easeOutCubic`, `sliceAlpha`, `wheelMod`, `type Slice`
  - `archive-core.ts` (extracted from `app.js`, no tests required): `hasRec(g)`, `chrono(a,b)`, `filterGames(games, f: ArchiveFilter, opts?: {ignoreYear?: boolean})`, `numberingByYear(games): Map<string,number>`, `groupByYear(list): {year, games}[]` (years desc, games `chrono`), `yearCounts(...)`, `tagCounts(games)`, `archiveStats(games)` (the numbers `renderStats` computes)
  - `types.ts`: `GameStatus = 'completed'|'in_progress'|'dropped'|'planned'`, `Game`, `Settings`, `ArchiveData`, `ArchiveFilter {year: number|'all'; tags: ReadonlySet<string>; status: string; rec: ''|'yes'|'no'; q: string}`, `Round`, `TallyRow`, `SearchGame`, `HistoryEntry`
- Rule: core modules import only each other, with explicit `.ts` extensions (Node needs them). Enable `"allowImportingTsExtensions": true` + `"noEmit": true` or `"rewriteRelativeImportExtensions": true` in `tsconfig.json`, whichever `ng build` accepts; use only erasable TS syntax (no `enum`, no parameter properties) so Node's type stripping runs them.

- [ ] **Step 1: Repoint the three tests** — replace the `createRequire(...)('../js/x.js')` lines with ESM imports from `../src/app/core/{text,rounds-core,wheel-core,env,errors}.ts`; assertions unchanged.
- [ ] **Step 2: Run `npm test`** — expected: the three suites FAIL with module-not-found; db and igdb suites pass.
- [ ] **Step 3: Port the modules** — translate the JS 1:1 into typed TS; drop the `module.exports` blocks and the `typeof normalizeTitle` / `require` shim in `rounds-core`. `esc()` is not ported (Angular escapes). Write `archive-core.ts` from `filtered`, `numberingByYear`, `chrono`, `renderGames` grouping and `renderStats` in `js/app.js`.
- [ ] **Step 4: Run `npm test`** — expected: all PASS. Run `npm run build` — expected: succeeds (core is compiled even if unused: import it from `main.ts` temporarily if tree-shaking skips type checking).
- [ ] **Step 5: Commit** — `Port pure logic to TypeScript core modules`.

### Task 3: Services

**Files:**
- Create: `src/app/services/{supabase,auth,rounds,archive,view-state}.service.ts`
- Modify: `src/app/app.config.ts` (add the five services to `providers`)

**Interfaces:**
- Consumes: `ENVS`, `pickEnv`, `errorText`, `requireRows`, `sortTally`, core types; `environment.requestedEnv`.
- Produces (all plain `@Injectable()` — no `providedIn`; each is listed explicitly in `providers` of `src/app/app.config.ts`):
  - `SupabaseService`: `readonly client: SupabaseClient | null` (null if creation throws), `readonly env: 'prod'|'dev'`. Options `{ auth: { detectSessionInUrl: true, persistSession: true, autoRefreshToken: true } }` — implicit flow, unchanged.
  - `ViewStateService`: signals `tab: WritableSignal<Tab>` (`Tab = 'games'|'choose'|'stats'|'about'`), `year`, `tags`, `status`, `rec`, `q`, `view: 'cards'|'list'` (persisted to `localStorage['view']`), `modal: WritableSignal<null | {kind:'game', id:string} | {kind:'winner', round: Round, game: TallyRow}>`; methods `setTab(t)`, `toggleTag(t)`, `toggleStatus(s)`, `toggleRec(r)`, `setView(v)`, `closeModal()`, `rememberTabForLogin()` (writes `sessionStorage['lg-return-tab']`), and on construction restores-and-removes that key once.
  - `AuthService`: `authChanges$: Observable<Session | null>` — the initial `getSession()` followed by every `onAuthStateChange`, re-emitted asynchronously (`observeOn(asapScheduler)` or equivalent — never call Supabase inside the callback), `shareReplay(1)`; signals `session`, `isAdmin: Signal<boolean>`, `profile: Signal<{name: string, avatar: string} | null>` derived from it (`switchMap` to the `is_admin` RPC / `profiles` query; errors → `false` / `null`); `signIn(): Observable<void>` (calls `viewState.rememberTabForLogin()`, then `signInWithOAuth({provider:'twitch', options:{redirectTo: location.origin + location.pathname}})`), `signOut(): Observable<void>`. Constructor runs the startup `error=` handling ported verbatim from `js/backend.js` (including the uncommitted `access_denied` rule). Name fallback chain and avatar fallback as in `renderAuthBox`.
  - `RoundsService`: the `api` object from `js/backend.js`, method for method, same queries and errors, each returning a lazy single-value `Observable` that errors exactly where the JS threw: `currentRound(): Observable<Round|null>`, `tally(id)`, `rejectedIds(id)`, `myVote(id)`, `vote(id, igdbId)`, `withdraw(id)`, `search(q): Observable<SearchGame[]>`, `history()`, `openRound(title)`, `closeRound(id)`, `reopenRound(id)`, `rejectGame(id, igdbId)`, `setWinner(id, igdbId)`. `isAdmin`/`profile`/`session` live in `AuthService`.
  - `ArchiveService`: `data: Signal<ArchiveData>` (initially `{settings:{}, games:[]}`), `load(): Observable<ArchiveData>` via `HttpClient.get('data.json', {headers: {'Cache-Control': 'no-cache'}})` (relative — resolves against base href; `provideHttpClient(withFetch())` in `app.config.ts`) that also sets `data`, `lastUpdated: Signal<string>` (computed: max of `games[].updatedAt` and `settings.updatedAt`).

- [ ] **Step 1: Implement the five services** per the interfaces above.
- [ ] **Step 2: Verify** — `npm run build` succeeds; `npm test` passes. Temporarily inject `RoundsService` + `AuthService` in the root component, subscribe to `currentRound()` and `authChanges$` and log them on http://localhost:8000 — expected: the dev project's seeded round is logged, session null. Remove the logging.
- [ ] **Step 3: Commit** — `Add Supabase, auth, rounds, archive and view-state services`.

### Task 4: Shell, styles, theme, auth box, about

**Files:**
- Create: `src/app/shell/app.component.{ts,html}`, `src/app/auth-box/auth-box.component.ts`, `src/app/about/about.component.ts`, `src/app/shared/cover.component.ts`
- Modify: `src/index.html`, `src/styles.scss` (replace with `css/style.css` content), `src/main.ts`

**Interfaces:**
- Consumes: `ViewStateService`, `ArchiveService`, `AuthService`, `plural`, `safeUrl`, `initials`, `placeholderStyle`.
- Produces: `<app-cover [url] [title] [cls] [lazy]>` — renders exactly the markup of `chooseCover`/`coverHtml` (`<div class="{cls}"><img …></div>` or `<div class="{cls} ph" style="placeholder"><span>II</span></div>`); archive card/modal variants that put the placeholder style on the parent `.cover` use `placeholderStyle` + `initials` directly. Shell template slots `@switch (tab())` with `<app-archive>`, `<app-choose>`, `<app-stats>`, `<app-about>` (archive/choose/stats are placeholders until Tasks 5–7).

- [ ] **Step 1: `src/index.html`** — head from current `index.html`: `lang="ru"`, title `Архив прохождений`, the inline theme pre-paint `<script>` verbatim, `<base href="/">`, `<app-root>`. Body markup moves into the shell template.
- [ ] **Step 2: Shell template** — hero (corners, globe, `#siteTitle`, `#siteSubtitle`, hero stats), nav (tabs with `.active`, search input bound to `q`, auth box), `<main class="wrap">` with the four sections keeping their ids/classes, footer `Обновлено {date}` (ru-RU long date), modal root. Typing in search while not on `games` switches to `games` (as `app.js`). Global keydown via `fromEvent(document, 'keydown')` + `takeUntilDestroyed`: `Escape` → `closeModal()`; `/` when focus isn't an `INPUT` → focus search. On init: subscribe `archive.load()`, then apply `settings.theme` via the ported `applyTheme` (sets `document.documentElement.className` and `localStorage['theme']`), `document.title` from `siteTitle`.
- [ ] **Step 3: Auth box** — signed out: `<button class="auth-btn">Войти через Twitch</button>` (alert `errorText(e)` on failure); signed in: avatar (`safeUrl`), name, `админ` badge, `Выйти`. Same classes as `renderAuthBox`.
- [ ] **Step 4: About** — `settings.about` or the fallback text verbatim from `app.js`, in `.panel` with `white-space` behaviour preserved (it uses `textContent`; keep newlines rendering the same as today).
- [ ] **Step 5: Verify** against the old site on :8001: hero, nav, footer, about identical; theme: set `localStorage.theme='green'`, hard reload — no pink flash; `/` focuses search; Twitch login on :8000 works and returns to the tab saved before login (switch to «О проекте», sign in → lands on «О проекте»); cancel the Twitch prompt → no alert, URL clean.
- [ ] **Step 6: Commit** — `Add app shell, theme, auth box and about`.

### Task 5: Archive and stats

**Files:**
- Create: `src/app/archive/{archive,year-bar,filter-bar,game-card,games-table,game-modal}.component.ts` (+ `.html` where the template is long), `src/app/stats/stats.component.{ts,html}`

**Interfaces:**
- Consumes: `ViewStateService` (filters, `modal`), `ArchiveService.data`, `archive-core.ts`, `text.ts`.
- Produces: game modal opens via `viewState.modal.set({kind:'game', id})`; rendered by the shell when `modal()?.kind === 'game'`.

- [ ] **Step 1: Archive** — port `renderGames`, `renderYears`, `renderFilters`, `cardHtml`, `tableHtml` to templates using `filterGames`/`groupByYear`/`numberingByYear`. Year buttons set `year` only (no `history.replaceState`). Result info `Найдено: X из Y`; empty state verbatim. Clicking a card/row (not a link inside it) opens the modal.
- [ ] **Step 2: Game modal** — port `openGame`; backdrop click and `✕` close; links via `safeUrl`, `target="_blank" rel="noopener"`.
- [ ] **Step 3: Stats** — port `renderStats` using `archiveStats`; clicking a bar/row sets `year`, switches to `games`, `window.scrollTo({top: 0})` (no hash).
- [ ] **Step 4: Verify** side-by-side with :8001: cards and table views, every filter chip, tag toggling, year counts, search incl. `ё`/alt titles (`одни из нас` finds TLOU), view persisted across reload, modal content, stats numbers and bar heights. Review Focus 4: temporarily edit `public/data.json` locally (do not commit) with a title `<b>x</b>"`, a link `javascript:alert(1)` and a game without cover → title shows literally, link not navigable, placeholder with initials; empty `games: []` → empty states.
- [ ] **Step 5: Commit** — `Port archive, game modal and stats`.

### Task 6: Choose tab (without wheel)

**Files:**
- Create: `src/app/choose/choose.store.ts`, `src/app/choose/{choose,admin-panel,my-pick,game-search,tally,history}.component.ts` (+ `.html`)
- Modify: `src/app/app.config.ts` (add `ChooseStore` to `providers`)

**Interfaces:**
- Consumes: `RoundsService`, `AuthService`, `ArchiveService` (for `archiveMatch`), `ViewStateService`, `rounds-core.ts`, `errorText`.
- Produces: `ChooseStore` (plain `@Injectable()`, provided explicitly in `app.config.ts` so it survives tab switches — not in `ChooseComponent.providers`, which would reset it on every mount): signals `data: Signal<ChooseData | null>` (`{session, admin, round, st, tally, rejected, myVote, history}`), `loadError`, `error` (shown once, cleared after next paint), `busy`, `spinning`, `q`, `results`, `searching`, `searchError`, `wheelRot: {roundId, rot} | null`; methods `reload()` (pushes into a `reload$` Subject), `act(op$: Observable<unknown>, onOk?)`, `pick(id)`, `withdraw()`, `reject(id)`, `open(title)`, `close()`, `reopen()`, `signIn()`, `searchInput(value)` (pushes into `query$`), and `setSpinning(b)` for Task 7. Semantics ported from `rounds.js`, expressed with RxJS:
  - Loading: `reload$` → `switchMap` to the combined load (`forkJoin` of round/admin/history, then tally/rejected/myVote) — `switchMap` replaces the `seq` guard. While `spinning()` is true, reload requests are held and the latest one runs once spinning turns false (e.g. buffer the request and release it on the `spinning` → false transition) — replaces `pending`.
  - `act`: ignored while `busy` or `spinning`; sets `busy`, clears `error`, subscribes `op$`; on success runs `onOk`; on error sets `error = errorText(e)`; always `finalize` → `busy = false` and `reload()`.
  - Search: `query$` → `tap` (set `q`, clear `searchError`; under 2 trimmed chars → clear results, `searching=false`) → `debounceTime(450)` → `switchMap(search)` with `catchError` → `searchError` (replaces `searchSeq` and the timer). Min 2 chars. `pick` clears search on success.
  - `reject` asks `confirm('Отклонить игру?')` first.
- `ChooseComponent` triggers `store.reload()` on init and on every `auth.authChanges$` emission while mounted (`takeUntilDestroyed`). `Изменить` focuses and scrolls the search input (`block:'center', behavior:'smooth'`). Enter in the round-title input = open.

- [ ] **Step 1: Implement `ChooseStore`** per the interface.
- [ ] **Step 2: Implement the components** porting `paintChoose`, `adminPanelHtml`, `myPickHtml`, `searchHtml`/`resultsHtml`, `tallyHtml`, `historyHtml` markup and copy verbatim (`CHOOSE_CHIP`, badges, `chooseVotes` plural, `chooseMeta`, `chooseDate`). Service-unavailable state when `SupabaseService.client` is null. In the `closed`/`done` states render a placeholder where the wheel goes (Task 7) but keep the numbered tally badges (`sliceAlpha`).
- [ ] **Step 3: Verify** with the DEV_SETUP end-to-end checklist sections "Signed out", "Viewer" and the admin items reject/close/reopen/open on :8000. Review Focus 3: double-click `Выбрать` → one request; type fast in search → only the last query's results show. Review Focus 2: signed out on the choose tab, sign in → returns to «Выбор игры».
- [ ] **Step 4: Commit** — `Port suggestion rounds tab`.

### Task 7: Wheel and winner modal

**Files:**
- Create: `src/app/choose/wheel-canvas.ts` (ported `createWheel` from `js/wheel.js`, `WHEEL_SPIN_MS = 6000`), `src/app/choose/wheel.component.ts`, `src/app/choose/winner-modal.component.ts`

**Interfaces:**
- Consumes: `wheel-core.ts`, `ChooseStore`, `RoundsService.setWinner`, `ViewStateService.modal`.
- Produces: `createWheel(canvas: HTMLCanvasElement, slices: Slice[], opts?: {onPointer?(i: number): void}) → {draw(rot?), spinTo(i): Observable<void>, readonly rotation, destroy()}` — drawing code unchanged; `spinTo` drives the animation with `animationFrames()` (RxJS) over `WHEEL_SPIN_MS`, emits once and completes when the wheel stops (unsubscribing stops the animation); `document.fonts.ready` is wrapped with `from()`. `<app-wheel>` owns the canvas, creates the wheel after view init, `destroy()` on destroy, shows `wheel-now` text `${i+1}. ${name}`; `done` → draws the winner position with `targetRotation(…, {turns:0, jitter:0})`; otherwise restores `store.wheelRot` if same round. Spin (admin, `closed` only): `pickWeighted(slices, secureRandom)`, `store.setSpinning(true)`, lock buttons, subscribe `spinTo`, then in `finalize` save `wheelRot` and `setSpinning(false)` (which releases any held reload); then open `{kind:'winner', round, game}`.
- Winner modal ports `showWinnerModal`: `Записать результат` → `setWinner`, close, clear `wheelRot`, reload; error shown inline with buttons re-enabled; `Крутить ещё`, `✕`, backdrop, `Escape` close; nothing closes while saving.

- [ ] **Step 1: Port `createWheel`** into `wheel-canvas.ts` (typed, otherwise verbatim).
- [ ] **Step 2: Implement `WheelComponent` and `WinnerModalComponent`**; replace the Task 6 placeholder; empty round → `В раунде нет игр`.
- [ ] **Step 3: Verify** the DEV_SETUP admin items spin / "Записать результат" / history / new round re-allows a rejected game; `wheel-now` updates during the spin; the slice under the pointer matches the modal; switch tabs and back after a spin → same angle. Review Focus 3: sign out in another tab during a spin → reload happens only after the wheel stops. Review Focus 5: green theme → wheel green.
- [ ] **Step 4: Commit** — `Port wheel and winner modal`.

### Task 8: Deploy workflow, remove the old site, docs

**Files:**
- Create: `.github/workflows/deploy.yml`
- Modify: `docs/DEV_SETUP.md`, `package.json`, `.gitignore`
- Delete: `index.html`, `js/`, `css/`, `scripts/`, the untracked `data.json`/`uploads/` copies and their `.gitignore` lines

**Interfaces:**
- Consumes: `npm test`, `npm run build` → `dist/levellag-site/browser`.

- [ ] **Step 1: Workflow** — on `push` to `main` and `workflow_dispatch`; `permissions: {contents: read, pages: write, id-token: write}`; `concurrency: {group: pages, cancel-in-progress: false}`; job `build`: `actions/checkout`, `actions/setup-node` (Node 24, npm cache), `npm ci`, `npm test`, `npm run build`, `actions/upload-pages-artifact` with `path: dist/levellag-site/browser`; job `deploy` (needs build, `environment: github-pages`): `actions/deploy-pages`. Use the current major versions of these actions.
- [ ] **Step 2: Remove the old site** and the `dev`/`dev:prod` scripts.
- [ ] **Step 3: Update `docs/DEV_SETUP.md`** — `npm start` / `npm run start:prod` / `npm run build` / `npm test`; replace every `?tab=choose` instruction with "open the «Выбор игры» tab"; replace "year hash links are unchanged" with "archive tabs and search work"; add "Deploy" section: Pages source must be **GitHub Actions** (Settings → Pages), workflow file, rollback (revert merge, switch source back to branch).
- [ ] **Step 4: Verify the production build under the subpath** (Review Focus 1): `npm run build`, copy `dist/levellag-site/browser` to `<scratchpad>/site/levellaggames.github.io/`, `npx http-server <scratchpad>/site -p 8090`, open http://localhost:8090/levellaggames.github.io/ → archive, covers and fonts load (no 404s in DevTools), and the Network tab shows requests to `ybsuxeviicgghipazycu.supabase.co` (prod — localhost:8090 with production config requests prod). `npm test` passes. Full DEV_SETUP end-to-end checklist on :8000 once more.
- [ ] **Step 5: Commit** — `Add Pages deploy workflow, remove the old static site`.

### Task 9: Cutover (with the owner)

- [ ] **Step 1:** Push the branch and open a PR to `main` (owner merges).
- [ ] **Step 2:** Owner merges and, within minutes, sets Settings → Pages → Source = **GitHub Actions**. Watch the workflow run to green.
- [ ] **Step 3:** Full DEV_SETUP checklist on https://levellagg.github.io/levellaggames.github.io/ against prod, including admin actions (owner cleans up rows afterwards).
- [ ] **Step 4:** If anything is broken: revert the merge on `main` and switch the Pages source back to the branch; report what failed.
