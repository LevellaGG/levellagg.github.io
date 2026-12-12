# Tab in the URL, smaller header, one-screen wheel tab — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The current tab lives in the URL (`?tab=archive|vote|stats|about`). The header keeps its design at about half the height. On the wheel tab, the wheel and the round's games fit on one screen without page scroll.

**Architecture:**
- No Angular router: `ViewStateService` reads `?tab=` on start, writes it with `history.pushState` and follows `popstate`.
- The header shrinks through CSS values only.
- On the wheel tab, `ChooseComponent` wraps the wheel, the tally and the history in a two-column `.choose-stage`.
- While that stage is shown, `AppComponent` sets a `fit-screen` class on `app-root`. Above 900px wide, that class turns the page into a `100dvh` flex column, so the stage takes the remaining height and the side column scrolls by itself.

**Tech Stack:** Angular 22 (zoneless, signals, standalone components), RxJS, SCSS (`src/styles.scss`), Supabase JS v2 (implicit OAuth flow).

**Spec:** `docs/superpowers/specs/2026-12-08-tab-url-compact-layout-design.md`

## Global Constraints

- Code comments are in English. UI copy stays Russian.
- No component or UI tests (project rule). Verify each task with `npm run build` and a manual check in the browser (`npm start`, http://localhost:4200, dev Supabase).
- Services are provided in `app.config.ts`. Do not use `providedIn: 'root'`.
- Async work uses Observables (`fromEvent` and similar). State lives in signals. No Promises.
- URL tab ids are exactly `archive`, `vote`, `stats` and `about`. A missing or unknown `?tab=` means `archive`.
- Other query params and the hash are preserved when the tab is written.
- Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Twitch login round-trip:** starting on `?tab=vote` and logging in must land back on «Выбор игры». The tokens arrive in the hash and Supabase must still consume them (Task 1, manual step).
2. **Back/forward:** after clicking Игры → Выбор игры → Статистика, Back twice must show Выбор игры, then Игры. It must not add new history entries along the way (Task 1).
3. **Typing in the search box on another tab** switches to `archive`. It must push one history entry, not one per keystroke (Task 1).
4. **Wheel tab at a short window (about 1440×780 viewport)**:
   - The page has no scrollbar.
   - The wheel shrinks to the free height.
   - The Крутить button stays visible.
   - The side column scrolls (Task 3).
5. **Wheel tab for an admin on a closed round** (admin bar plus mode buttons): it still fits. Resizing the window redraws the canvas sharp at the right angle (Task 3).

---

### Task 1: Tab in the URL

**Files:**
- Modify: `src/app/services/view-state.service.ts`
- Modify: `src/app/shell/app.component.ts` (tab ids in `tabs`, `onSearch`)
- Modify: `src/app/shell/app.component.html:55-67` (`@case` ids)
- Modify: `src/app/stats/stats.component.ts:31`
- Modify: `src/app/services/auth.service.ts:56-70` (`signIn`)

**Interfaces:**
- Produces:
  - `export type Tab = 'archive' | 'vote' | 'stats' | 'about'`
  - `ViewStateService.tab: WritableSignal<Tab>`. Read it, but change it only through `setTab`.
  - `ViewStateService.setTab(t: Tab): void`. It pushes a history entry only when `t` differs from the current tab.
- Removes: `ViewStateService.rememberTabForLogin()` and the `lg-return-tab` sessionStorage key.

- [ ] **Step 1: Rewrite tab handling in `ViewStateService`**
  - `TABS: readonly Tab[] = ['archive', 'vote', 'stats', 'about']`
  - Add `private tabFromUrl(): Tab`, which reads `new URLSearchParams(location.search).get('tab')`. Unknown values give `'archive'`.
  - Initialise `tab` from `tabFromUrl()`. Do not rewrite the URL on start, so a bare address stays bare.
  - `setTab(t)`:
    - If `t === this.tab()`, return.
    - Otherwise set the signal, then `const url = new URL(location.href); url.searchParams.set('tab', t); history.pushState(null, '', url);`.
  - In the constructor, `fromEvent(window, 'popstate').pipe(takeUntilDestroyed())` sets `this.tab` from `tabFromUrl()`. It writes the signal directly, never through `setTab`, so it adds no history entry.
  - Delete `RETURN_TAB_KEY`, `rememberTabForLogin()` and `restoreTab()`.

- [ ] **Step 2: Rename the ids at the call sites**
  - `app.component.ts`: `games` becomes `archive` and `choose` becomes `vote`.
    - Labels stay «Игры» and «Выбор игры».
    - `onSearch` switches to `'archive'`. `setTab` already pushes only on a change, so typing pushes once.
  - `app.component.html`: `@case ('archive')` and `@case ('vote')`.
  - `stats.component.ts` `goYear`: `setTab('archive')`.

- [ ] **Step 3: Keep the tab through Twitch login in `AuthService.signIn`**
  - Remove the `rememberTabForLogin()` call. Drop the `viewState` injection if nothing else uses it.
  - Set `redirectTo: location.origin + location.pathname + location.search`.

- [ ] **Step 4: Build**

  Run: `npm run build`
  Expected: build succeeds with no errors. `grep -rn "'games'\|'choose'\|rememberTabForLogin" src/app` finds only `rounds.service.ts` (`c.from('games')`).

- [ ] **Step 5: Manual check** (`npm start`, http://localhost:4200)
  - Click each tab: the address shows `?tab=archive`, `?tab=vote`, `?tab=stats` and `?tab=about`.
  - Reload on `?tab=stats`: it stays on Статистика. `?tab=nonsense` and a bare `/` open Игры.
  - Click Игры → Выбор игры → Статистика, then press Back twice: Выбор игры, then Игры.
  - On Статистика, type «abc» in the search box: it switches to Игры, and one Back returns to Статистика.
  - Statistics year link: it opens Игры with the year filter, and the address shows `?tab=archive`.
  - On `?tab=vote`, log in with Twitch: you land back on `?tab=vote`, logged in, and the token hash is gone.
    - **If Supabase sends you to the bare site URL instead**, the dev project's redirect allow-list does not accept the query.
    - Stop and tell the user which allow-list entry is needed (`http://localhost:4200/**` for dev, `https://<site-domain>/**` for prod). Supabase allow-list globs then match the `?tab=` URLs.

- [ ] **Step 6: Commit**

```bash
git add src/app/services/view-state.service.ts src/app/shell/app.component.ts src/app/shell/app.component.html src/app/stats/stats.component.ts src/app/services/auth.service.ts
git commit -m "Keep the current tab in the URL (?tab=archive|vote|stats|about)"
```

### Task 2: Smaller header

**Files:**
- Modify: `src/styles.scss` (the `/* ---------- hero` block, lines ~72-146, and the hero rules in `@media (max-width: 760px)`, ~lines 388-389)

**Interfaces:** none (CSS only).

- [ ] **Step 1: Apply the approved values in the base hero rules.** Change these in place; don't add overrides:
  - `.hero`: `min-height: 0; padding-top: 18px; padding-bottom: 64px`
  - `.logo`: `font-size: clamp(28px, 4vw, 46px); margin: 18px 0 0`
  - `.subtitle`: `margin: 8px auto 0; font-size: 13px`
  - `.hero-top`: `gap: 12px`
  - `.hero-stat`: `padding: 3px 12px; min-width: 0`
  - `.hero-stat b`: `display: inline; font-size: 18px; margin-right: 6px`
  - `.hero-stat span`: `font-size: 11px`
  - `.hero .globe`: `width: 180px; height: 180px; top: 10px`
  - `.hero .globe-line`: `height: 12px`
  - `.hero .corner`: `width: 72px; height: 72px; top: 18px`
  - `.hero .floor`: `height: 80px`

- [ ] **Step 2: Fix the ≤760px rules so they don't enlarge the header again**
  - `.hero .corner { width: 56px; height: 56px; top: 16px; }`
  - `.hero .globe { width: 150px; height: 150px; }`

- [ ] **Step 3: Build and check**

  Run: `npm run build`. Expected: success.

  Manually, at 1440px wide: the header (from the top of the page to the nav) is about 230px, and it looks like the approved mockup with the globe, pulsing corners, grid floor, centred logo and stat tiles in one row. At 390px wide, the logo and stat tiles wrap without overlapping the corners.

- [ ] **Step 4: Commit**

```bash
git add src/styles.scss
git commit -m "Shrink the header to about half its height, same design"
```

### Task 3: Wheel tab on one screen

**Files:**
- Modify: `src/app/choose/choose.component.html`
- Modify: `src/app/choose/choose.component.ts` (computed `stage`)
- Modify: `src/app/shell/app.component.ts` (host class `fit-screen`)
- Modify: `src/styles.scss` (game choice block, after `.choose-wheel` / `.wheel-*` rules)

**Interfaces:**
- Consumes: `Tab` ids from Task 1 (`'vote'`). Also `ChooseStore.data: Signal<ChooseData | null>` (`st: RoundState`, `tally: TallyRow[]`, `history`).
- Produces:
  - The CSS classes `.choose-stage` (two-column wrapper) and `.choose-side` (right column).
  - `fit-screen` on `app-root`.

- [ ] **Step 1: Restructure `choose.component.html`.** When `d.st` is `closed` or `done` and `d.tally.length > 0`, render this instead of the separate wheel, tally and history blocks:

```html
<div class="choose-stage">
  <div app-wheel [data]="d"></div>
  <div class="choose-side">
    <app-tally [data]="d" />
    <section app-history [list]="d.history"></section>
  </div>
</div>
```

  - Every other state renders exactly as today, in the same order: the «В раунде нет игр» note, `app-tally` when `st !== 'none'`, and then history.
  - Add `protected readonly stage = computed(...)` in `choose.component.ts` for that condition and use it in the template.

- [ ] **Step 2: Flag the page in `AppComponent`**
  - Add `protected readonly fitScreen = computed(() => this.tab() === 'vote' && <same stage condition on this.choose.data()>)`.
  - Add `host: { '[class.fit-screen]': 'fitScreen()' }` to the component.
  - Keep the condition next to the one in `ChooseComponent`. If you'd rather not repeat it, expose one `ChooseStore.stageShown` computed and use it in both places.

- [ ] **Step 3: Styles.** Layout contract:
  - **Default (any width):** `.choose-stage { display: contents }` and `.choose-side { display: contents }`. The page stacks exactly as today.
  - **Inside `@media (min-width: 900px)`:**
    - `app-root.fit-screen` is a flex column with `height: 100dvh`. Its `main` gets `flex: 1; min-height: 0; display: flex; flex-direction: column` and the footer is hidden. Also set `footer { display: none }` scoped to `.fit-screen`.
    - `.fit-screen .choose` fills `main` (`flex: 1; min-height: 0`) and keeps `padding-bottom: 16px`.
    - `.choose-stage` is a grid with `grid-template-columns: minmax(0, 1.15fr) minmax(320px, 1fr)`, `gap: 24px`, `flex: 1` and `min-height: 0`.
    - **Wheel column** (`.choose-stage .choose-wheel`): a flex column with `min-height: 0`. `.wheel-box` gets `flex: 1; min-height: 0; container-type: size; display: grid; place-items: center` (and drops `max-width`). The canvas is `width: min(100cqw, 100cqh); height: auto` (aspect-ratio stays 1/1).
    - The existing `ResizeObserver` in `wheel-canvas.ts` redraws on size change. Don't change `wheel-canvas.ts` unless the manual check shows blur.
    - **Side column** (`.choose-side`): a flex column with `gap: 18px; overflow-y: auto; min-height: 0; padding-right: 6px`. Inside it, `.tally` gets `grid-template-columns: 1fr` and a smaller cover is fine. Keep the slice-number badge, the votes, the badges, «Поддержать» and the admin ✕.

- [ ] **Step 4: Build**

  Run: `npm run build`. Expected: success.

- [ ] **Step 5: Manual check on a closed round** (dev DB; log in as admin to close a round if needed)
  - At a 1440×780 viewport:
    - The page has no vertical scrollbar.
    - The wheel and the Крутить button are visible on the left.
    - The game list and «Прошлые победители» are on the right and scroll inside the column.
  - Admin on a closed round (admin bar plus mode buttons): it still fits at the same size.
  - Spin in «На выбывание» mode: knocked-out cards grey out in the right column during the run.
  - Resize the window narrower and shorter: the wheel shrinks, stays sharp, and keeps its angle.
  - Below 900px wide: the same stacked layout as before, with normal page scroll and the footer visible.
  - Open round (`st` is `open-voter`) and the other tabs: unchanged, the footer is visible and the page scrolls normally.
  - Finished round (`done`): the wheel shows the winner slice and the layout is the same as for a closed round.

- [ ] **Step 6: Commit**

```bash
git add src/app/choose/choose.component.html src/app/choose/choose.component.ts src/app/shell/app.component.ts src/styles.scss
git commit -m "Fit the wheel tab on one screen: wheel left, games and past winners right"
```
