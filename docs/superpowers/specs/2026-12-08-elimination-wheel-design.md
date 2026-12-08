# Elimination wheel — design

## Intent
Choosing the round's game should be fun to watch on stream. Today the admin presses «Крутить», the wheel turns once for 6 s and a winner pops up. We want (a) a longer spin that slows gradually to a full stop, and (b) an optional elimination mode where games are knocked out one by one until one remains.

## Goals
- A switch next to «Крутить» (admin, closed round only): **Обычное** / **На выбывание**.
- **Normal:** one spin, ~11 s, smoother slowdown (the wheel visibly creeps over the last slices).
- **Elimination:** one spin per press of «Крутить»; each stop knocks out the slice under the pointer until one game is left; then the winner modal opens as today.
- Normal mode: winning odds exactly as today (weighted by votes).
- Elimination mode: what you see is what happens: slices are sized by 1/votes and the slice the wheel stops on is knocked out. More votes → safer game. Odds match the vote share with 2 games and favour leaders with more (e.g. votes 5/3/1/1 → 56/32/6/6 % instead of 50/30/10/10 %); accepted by the user.

## Non-goals / anti-goals
- No change to the DB, RPCs or how the result is saved (`set_round_winner`).
- Viewers' browsers don't animate anything; the show is on the admin's screen (streamed).
- Anti-goal: elimination that inverts the vote weighting (more votes → knocked out sooner). Knocking out by vote-sized slices would do that; hence the inverse sizes.

## Approaches considered
1. **Spin → knock out → repeat** *(chosen)*: each spin stops on a game, its slice flashes and is removed, the rest re-grow to fill the circle; the admin presses «Крутить» for the next spin. Most readable "who just got knocked out" moment; reuses the current wheel.
2. Roulette-style highlight hops between still slices, removes them, one real spin for the last 2–3. Faster for many games, but less of a wheel.
3. One long spin that sheds a slice every few seconds. Smooth, but hard to read with many slices and fiddly timing.

## Design
- **Fairness:** normal mode picks the winner with `pickWeighted` over vote-sized slices (unchanged). Elimination mode shows `inverseSlices` (size ∝ 1/votes) as soon as the mode is selected; each press picks the knocked-out game with `pickWeighted` over the current inverse slices (same as a uniformly random stop) and the wheel is aimed at it. When one game is left, it wins. (First version pre-picked the winner by votes and knocked out the others in uniform order; replaced because the slice sizes then meant nothing during elimination.)
- **Timing (elimination):** every spin is a full normal-length spin (~11 s), so all spins feel the same. A short pause (~1 s) after each stop for the knockout effect (slice flash/fade) before the wheel re-forms.
- **Easing:** replace `easeOutCubic` for spins with a stronger, longer tail (e.g. ease-out quart/quint or an exponential decay), more turns for the long spin.
- **Wheel after a knockout:** slices are rebuilt from the remaining games (still sized by 1/votes). Remaining slices **keep their original numbers**, so they still match the tally cards. Shading alternation is recomputed for the remaining slices.
- **Tally cards:** eliminated games are dimmed with a «выбыл» badge during the run (state lives in the store alongside `spinning`/`wheelRot`; cleared on reload/new round).
- **Locking:** each spin locks the buttons while it runs; between spins the mode switch stays locked until the run ends (or a round action resets it), and a «Осталось игр: N» note shows progress. Leaving the tab mid-spin cancels the whole run: no result, knockouts dropped, the wheel comes back whole.
- **Switch:** remembered per session in the store (my call; not persisted).

## Left to the builder
Exact durations/easing curve, the knockout visual, the switch's look (styled like existing `choose-btn`), and unit tests for the new pure helpers in `wheel-core.ts` (elimination order never includes the winner, duration ramp).
