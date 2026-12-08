# Elimination Wheel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Longer, smoother wheel spin plus an admin switch for an elimination mode that knocks games out one spin at a time until the vote-weighted winner remains.

**Architecture:** Pure math (elimination order, durations, easing, slice rebuild) goes in `core/wheel-core.ts` with node tests. The canvas wheel (`wheel-canvas.ts`) gains swappable slices, a knockout animation and per-spin duration/turns. `WheelComponent` runs the elimination as one RxJS chain; `ChooseStore` holds the mode and the knocked-out ids so the tally cards and a re-created wheel can show them.

**Tech Stack:** Angular (signals, OnPush, explicit providers), RxJS, canvas 2D, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-08-elimination-wheel-design.md`

## Global Constraints

- Code comments in English; UI copy in Russian: `Обычное`, `На выбывание`, `выбыл`.
- Observables for async, signals for state; no Promises in new code.
- No `providedIn: 'root'`; no new services needed.
- Tests only for pure `wheel-core.ts` helpers (no component/UI tests).
- No DB/RPC changes; result still saved through the existing winner modal.
- Winner is chosen with `pickWeighted(slices, secureRandom)` before any animation, in both modes.
- Normal spin: 11 000 ms. Elimination: 3 000 ms when many remain, ramping to 11 000 ms for the 2-game spin; ~900 ms knockout effect after each stop.
- Work on a new branch `elimination-wheel` from `main`.

## Review Focus

- Elimination with **1 game**: no spins needed beyond one normal spin; winner modal opens. (Task 3 test: `eliminationOrder(1, 0)` is `[]`; Task 4 falls back to the normal spin when order is empty.)
- **Leaving the tab mid-elimination and coming back**: the re-created wheel shows only the remaining slices and the run finishes. (Task 4: effect filters by `store.knockedOut` for the same round.)
- **Spinning again after closing the winner modal without saving**: knockouts reset at the start of each spin. (Task 4.)
- **Slice numbers after knockouts** still match the tally card numbers. (Task 1 test: `remainingSlices` keeps `num`.)
- **Odds**: the winner is never knocked out. (Task 1 test: `eliminationOrder` never contains the winner and contains every other index once.)

---

### Task 1: Pure helpers in wheel-core

**Files:**
- Modify: `src/app/core/wheel-core.ts`
- Test: `tests/wheel-core.test.mjs`

**Interfaces:**
- Produces:
  - `Slice` gains `num: number` (1-based position in the original tally). `buildSlices` sets `num = i + 1`.
  - `remainingSlices(all: Slice[], outIds: number[]): Slice[]` — rebuilds geometry from the slices whose `igdb_id` is not in `outIds` (compare with `Number()`), weights unchanged, `num` kept.
  - `eliminationOrder(n: number, winner: number, rand?: () => number): number[]` — Fisher–Yates shuffle of `[0..n-1]` without `winner`; `rand` defaults to `secureRandom`.
  - `spinDuration(left: number): number` — ms for a spin with `left` slices on the wheel: `left <= 2 → 11000`, else `Math.max(3000, 11000 - (left - 2) * 2000)`.
  - `spinTurns(ms: number): number` — `Math.round(ms / 1000) + 1` (3 s → 4 turns, 11 s → 12 turns).
  - `easeOutQuint(t: number): number` — `1 - (1 - t)^5`. Keep `easeOutCubic` (tested, harmless).
  - `NORMAL_SPIN_MS = 11000`, `KNOCKOUT_MS = 900` exported constants.

- [ ] **Step 0:** `git switch main && git pull && git switch -c elimination-wheel`; copy the spec file onto the branch if it is untracked (it is) and commit it with the plan: `git add docs/superpowers && git commit -m "Add elimination wheel design and plan"`.

- [ ] **Step 1: Write failing tests** in `tests/wheel-core.test.mjs` (extend the import list):

```js
test('buildSlices numbers slices from 1', () => {
  assert.deepEqual(mk([1, 2, 3]).map(s => s.num), [1, 2, 3]);
});

test('remainingSlices keeps numbers and re-fills the circle', () => {
  const r = remainingSlices(mk([3, 1, 1]), [1]);
  assert.deepEqual(r.map(s => s.num), [1, 3]);
  assert.equal(r[0].start, 0);
  assert.equal(r[1].end, TAU);
  assert.ok(Math.abs((r[0].end - r[0].start) / (r[1].end - r[1].start) - 3) < 1e-9);
});

test('eliminationOrder: every loser once, never the winner', () => {
  for (const [n, w] of [[1, 0], [2, 1], [5, 2], [9, 0]]) {
    const o = eliminationOrder(n, w, Math.random);
    assert.equal(o.length, n - 1);
    assert.ok(!o.includes(w));
    assert.deepEqual([...o].sort((a, b) => a - b), [...Array(n).keys()].filter(i => i !== w));
  }
});

test('spinDuration ramps from 3 s to 11 s', () => {
  assert.equal(spinDuration(2), 11000);
  assert.equal(spinDuration(3), 9000);
  assert.equal(spinDuration(6), 3000);
  assert.equal(spinDuration(30), 3000);
});

test('easeOutQuint endpoints', () => {
  assert.equal(easeOutQuint(0), 0);
  assert.equal(easeOutQuint(1), 1);
});
```

- [ ] **Step 2:** Run `npm test` — expected FAIL (missing exports).
- [ ] **Step 3:** Implement the helpers above in `wheel-core.ts`.
- [ ] **Step 4:** Run `npm test` — expected all PASS (old tests included).
- [ ] **Step 5:** Commit `Add elimination helpers to wheel-core`.

### Task 2: Canvas wheel — swappable slices, knockout, per-spin timing

**Files:**
- Modify: `src/app/choose/wheel-canvas.ts`

**Interfaces:**
- Consumes: Task 1 (`Slice.num`, `easeOutQuint`, `spinTurns`, `NORMAL_SPIN_MS`, `KNOCKOUT_MS`, `targetRotation`).
- Produces (`Wheel` interface):
  - `spinTo(index: number, ms?: number): Observable<void>` — `ms` defaults to `NORMAL_SPIN_MS`; target via `targetRotation(slices, index, start, { turns: spinTurns(ms) })`; eased with `easeOutQuint`.
  - `knockOut(index: number): Observable<void>` — over `KNOCKOUT_MS` the slice blinks white a few times then fades to transparent (redraw each frame with that slice's fill overridden); completes after the last frame.
  - `setSlices(next: Slice[]): void` — replaces slices, resets `pointed = -1`, redraws at the current rotation.
  - `createWheel(canvas, slices, { onPointer?(s: Slice): void })` — callback now receives the slice, not the index.
  - `WHEEL_SPIN_MS` removed (replaced by `NORMAL_SPIN_MS`).
- Number labels draw `s.num`, not `i + 1`. Shading stays `sliceAlpha(i, slices.length)` over the current slices.

- [ ] **Step 1:** Implement the changes; `slices` becomes a `let`.
- [ ] **Step 2:** `npx ng build` — expected to fail only in `wheel.component.ts` (onPointer signature); fixed in Task 4. Do not commit separately; commit with Task 4.

### Task 3: Store state for mode and knockouts

**Files:**
- Modify: `src/app/choose/choose.store.ts`

**Interfaces:**
- Produces:
  - `readonly spinMode = signal<'normal' | 'elim'>('normal')` — session only.
  - `readonly knockedOut = signal<{ roundId: number; ids: number[] } | null>(null)`.
  - `knockedOutIds(roundId: number): number[]` — `ids` if `roundId` matches, else `[]`.

- [ ] **Step 1:** Add the members with short English comments next to `wheelRot`.

### Task 4: Wheel component — switch and elimination run

**Files:**
- Modify: `src/app/choose/wheel.component.ts`
- Modify: `src/styles.scss` (switch next to `.choose-spin`)

**Interfaces:**
- Consumes: Tasks 1–3.

- [ ] **Step 1: Template.** Inside the existing admin/closed block, before the spin button, a two-button segmented switch (`choose-btn small`, active one gets `primary`, `[disabled]="store.locked()"`, `aria-pressed`): `Обычное` / `На выбывание`, bound to `store.spinMode`. Wrap switch + button in `div.wheel-controls` (flex, centered, gap, wraps on mobile).
- [ ] **Step 2: Effect.** Build the wheel from `remainingSlices(slices, store.knockedOutIds(r.id))` (read the store untracked) when `d.st === 'closed'`; the full slices otherwise. `onPointer: s => this.now.set(`${s.num}. ${s.name}`)`.
- [ ] **Step 3: `spin()`.**
  - Pick `win = pickWeighted(full, secureRandom)`; set `store.knockedOut` to `{ roundId, ids: [] }`; redraw with full slices (`wheel.setSlices(full)`); `setSpinning(true)`.
  - Normal mode, or `eliminationOrder` empty: `wheel.spinTo(win)` as today.
  - Elimination: `from(order).pipe(concatMap(loser => …))` where each step finds the loser's index in the wheel's current slices by `igdb_id`, `spinTo(idx, spinDuration(current.length))`, then `knockOut(idx)`, then appends the id to `store.knockedOut`, computes `remainingSlices(full, ids)` and `setSlices` it.
  - Keep the existing `finalize` (save `wheelRot`, `setSpinning(false)`) and open the winner modal on `complete` with `full[win]`.
- [ ] **Step 4:** `npx ng build` — expected success.
- [ ] **Step 5:** Commit `Add elimination spin mode and longer spin`.

### Task 5: Tally cards show knockouts

**Files:**
- Modify: `src/app/choose/tally.component.ts`, `tally.component.html`, `src/styles.scss`

- [ ] **Step 1:** In `view()`, when `d.st === 'closed'`, read `store.knockedOutIds(r.id)`; each card gets `out: boolean`. Badge `alpha` is `sliceAlpha` of the card's position among the non-knocked-out cards (`n` = remaining count) so it matches the wheel; knocked-out cards keep their number.
- [ ] **Step 2:** Template: `[class.out]="c.out"`; badge `<span class="choose-badge warn">выбыл</span>` when `c.out`.
- [ ] **Step 3:** CSS: `.tally-card.out { opacity: .4; filter: grayscale(1); transition: opacity .4s, filter .4s; }`, `.tally-card.out .tally-name { text-decoration: line-through; }`.
- [ ] **Step 4:** `npx ng build` and `npm test` — both succeed.
- [ ] **Step 5:** Commit `Dim knocked-out games on the tally`.

### Task 6: Manual check

- [ ] Run the app against the dev Supabase project with a closed round (≥4 games): normal spin is ~11 s with a long tail; elimination knocks out one game per spin, spins lengthen, numbers match cards, cards dim, the winner modal opens at the end; switching tabs mid-run and returning shows the remaining slices; closing the modal and spinning again resets knockouts; a 1-game round works in both modes.
