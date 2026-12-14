# Channel points wheel — implementation plan

Design: `docs/superpowers/specs/2026-12-14-channel-points-wheel-design.md`.

**Goal:** viewers stake credits bought with channel points on one game per round; the wheel weighs games by the sum of
their stakes. Free votes end.

**How to work:** one task = one commit, announced to the streamer before it starts and committed only with her OK.
Tests first where there is logic (database rules, pure libs). Dev project only until the rollout task.

## Success criteria

1. A redemption of one of the four rewards adds exactly its cost as credits to that Twitch account, once, even when
   Twitch delivers the event twice. A forged or stale event adds nothing. (Task 2 tests.)
2. A viewer can stake only on one game per round, at least 3000 at first, never more than the balance, only while the
   round is open, never on a rejected game; they can raise the stake. (Task 1 tests.)
3. Balance = credits − stakes; rejected games give their stakes back; finished rounds keep them spent. (Task 1 tests.)
4. The wheel slices and the winner chance follow the stake sums. (Task 5 tests.)
5. Nobody but the Edge Functions writes credits or rewards; nobody writes votes except through `place_stake`.
   (Task 1 tests.)

## File structure

- Modify `supabase/schema.sql`: `point_rewards`, `point_credits`, `votes.amount`, `place_stake`, `my_credits`,
  `points_status`, `round_tally.points`; drop the client write policies on `votes`.
- Create `supabase/functions/twitch-eventsub/index.ts` + `lib.ts`, `supabase/functions/points-connect/index.ts` +
  `lib.ts`.
- Create `scripts/fake-redemption.mjs` (dev only).
- Create `src/app/voting/points/`: `points-api.ts` (`PointsApi`: balance, stake, connect), `stake-rules.ts` (pure),
  `stake-box.ts` + `.html` (balance and stake form), `points-connect.ts` (admin button).
- Modify `src/app/voting/`: `voting-store.ts`, `voting-tab.*`, `round/rounds-api.ts` (drop `vote`/`withdraw`),
  `round/round.ts`, `round/round-rules.ts`, `ballot/*`, `wheel/wheel-math.ts`, `wheel/winner-modal.*`;
  `src/app/auth/auth.ts` (sign-in with extra scopes); `src/app/supabase/errors.ts`; `src/i18n/*.json`;
  `src/styles.scss`; `docs/DEV_SETUP.md`.
- Tests: `tests/db-points.test.mjs`, `tests/eventsub-lib.test.mjs`, `tests/points-connect-lib.test.mjs`,
  `tests/stake-rules.test.mjs`; update `tests/db-votes.test.mjs`, `tests/wheel-math.test.mjs`,
  `tests/round-rules.test.mjs`.

---

### Task 1: Database — credits, stakes, balance

**Files:** `supabase/schema.sql`, `tests/db-points.test.mjs`, `tests/db-votes.test.mjs`, `tests/db-helpers.mjs`

- `point_rewards (reward_id text primary key, credits int not null check > 0, created_at)`.
- `point_credits (redemption_id text primary key, twitch_user_id text not null, twitch_login text, reward_id text,
  credits int not null check > 0, redeemed_at timestamptz not null)`, index on `twitch_user_id`.
- Both: RLS on, no client grants or policies (service role only).
- `votes.amount int check (amount is null or amount > 0)`.
- `my_twitch_id()` (security definer, internal): `provider_id` of the caller's `auth.identities` row with
  `provider = 'twitch'`.
- `my_credits()` → int: `sum(point_credits.credits)` for `my_twitch_id()` − `sum(votes.amount)` for `auth.uid()`.
- `place_stake(p_round bigint, p_igdb bigint, p_amount int)` → the caller's vote row, in one transaction, `for update`
  on the round: `unauthorized` (no Twitch identity), `round_not_open`, `game_rejected`, `stake_other_game` (existing
  stake on another game), `stake_too_small` (new total < 3000), `bad_amount` (≤ 0 or null), `not_enough_credits`.
  Inserts or adds to `amount`. The game must exist in `games` (as votes do today).
- `points_status()` → `{connected boolean}` for everyone (true when `point_rewards` has rows).
- Drop policies `votes_insert`, `votes_update`, `votes_delete`; grants on `votes` stay select only.
- `round_tally` gets `points` = `sum(coalesce(amount, 0))` per game.
- `set_round_winner` keeps its check (the game has a vote row in the round).
- Tests (PGlite): every rule above with its error code; balance after credits, stakes, raise, reject, finished round;
  direct insert / update / delete on votes, credits, rewards refused for anon and viewers; duplicate redemption id
  refused by the primary key; `round_tally.points` sums stakes. Old vote tests that used direct inserts move to
  `place_stake` (helpers seed credits through the owner role).

Commit: `Add credits and stakes for the channel points wheel`.

### Task 2: `twitch-eventsub` Edge Function and fake redemptions

**Files:** `supabase/functions/twitch-eventsub/index.ts` + `lib.ts`, `tests/eventsub-lib.test.mjs`,
`scripts/fake-redemption.mjs`

- `lib.ts` (pure, Web Crypto only): `verifySignature(secret, headers, body)` per Twitch docs
  (`HMAC-SHA256(secret, id + timestamp + body)`, `sha256=` prefix, constant-time compare); `isFresh(timestamp, now)`
  (≤ 10 minutes); `redemptionRow(event, rewards)` → row or null for other rewards.
- `index.ts`: POST only; bad signature or stale → 403; `webhook_callback_verification` → the challenge as text/plain;
  `revocation` → logged, 204; `notification` of `channel.channel_points_custom_reward_redemption.add` → insert into
  `point_credits` with the service role, `on conflict do nothing`; always 204 for handled notifications.
- Secret `TWITCH_EVENTSUB_SECRET` (10–100 ASCII chars).
- `scripts/fake-redemption.mjs --reward <id> --user <twitch id> --login <name>`: builds a notification like Twitch's,
  signs it with the secret from an env var, posts it to the dev function URL. Refuses the prod URL.
- Tests: Twitch's signature example, a tampered body, a stale timestamp, mapping of a redemption, other rewards ignored.

Commit: `Credit channel point redemptions through an EventSub webhook`.

### Task 3: «Подключить баллы канала»

**Files:** `supabase/functions/points-connect/index.ts` + `lib.ts`, `tests/points-connect-lib.test.mjs`,
`src/app/auth/auth.ts`, `src/app/voting/points/points-api.ts`, `points-connect.ts`, `src/app/voting/round/admin-panel.*`

- Admin button (while `points_status().connected` is false): signs in with Twitch again with
  `scopes: 'channel:read:redemptions channel:manage:redemptions'` and a return marker; back on the site it sends
  `session.provider_token` to `points-connect`.
- `points-connect`: checks the caller is admin (bearer token + `admins`, as `igdb-search` does); with the Twitch token
  reads the broadcaster id (`GET /helix/users`), creates the missing rewards (`POST /helix/channel_points/custom_rewards`,
  title, cost, `is_user_input_required: false`, `should_redemptions_skip_request_queue: true`), upserts `point_rewards`;
  with an app token (client credentials) creates the EventSub subscription (`version 1`, condition
  `broadcaster_user_id`, transport webhook to the `twitch-eventsub` URL with the secret) unless one exists. Never
  stores or echoes the Twitch token. Answers `{connected: true, rewards: 4}` or a short error code.
- `lib.ts`: reward list (titles RU, costs 1000/3000/5000/10000), request bodies, which rewards are missing.
- Dev check: connect is not run against the real channel from localhost (the dev project would get real
  redemptions); in dev, rewards are inserted by hand into `point_rewards` and events come from `fake-redemption.mjs`.

Commit: `Let the admin connect channel point rewards from the site`.

Done with a change: «Отключить» was added (rewards off, subscription removed), and rewards are created switched off
and only switched on after the webhook is subscribed. Tested on the real channel from the dev project, off stream.

### Task 4: Stakes on the site

**Files:** `src/app/voting/points/*`, `voting-store.ts`, `voting-tab.*`, `round/rounds-api.ts`, `round/round-rules.ts`,
`ballot/*`, `errors.ts`, `src/i18n/*.json`, `src/styles.scss`, `tests/stake-rules.test.mjs`, `tests/round-rules.test.mjs`

- `PointsApi`: `credits()`, `stake(round, igdb, amount)`, `status()`.
- `stake-rules.ts` (pure): the amount the form allows (min 3000 for a first stake, > 0 for a raise, ≤ balance), what
  the search row offers (stake / raise / your game / another game is yours / rejected).
- Voting tab: balance line and how-to with the reward names; search rows with an amount field and «Поставить»; my
  stake block «Твоя ставка: N на X» with «Добавить»; no withdraw; «баллы канала ещё не подключены» while not connected.
- `RoundsApi.vote` / `withdraw` go away. Error codes get RU/EN texts.

Commit: `Stake credits on a game instead of voting`.

Done with a change: instead of one amount field and «Поставить» buttons on every game, a game is chosen first and
staked on in a stake card (quick amounts, own amount, one button naming the sum and the game).

### Task 5: Wheel and tally by points

**Files:** `wheel/wheel-math.ts`, `wheel/winner-modal.*`, `ballot/tally.*`, `round/round-rules.ts`,
`tests/wheel-math.test.mjs`

- `buildSlices` weighs by `points` when the round has stakes, else by `vote_count` (old rounds).
- Tally sorts by points, shows «12 000 баллов» and the number of backers; winner modal shows points.
- Tests: slice angles and `pickWeighted` follow points; old rounds still use votes.

Commit: `Weigh the wheel by staked points`.

Done; the round list button became «Поддержать» (staking on a game someone else proposed).

Added after task 5: the admin sets the minimum stake (`point_settings`, `set_min_stake`, «Минимальная ставка» in the
admin panel). Commit: `Let the admin set the minimum stake`.

### Task 6: Docs and rollout

- `docs/DEV_SETUP.md`: secret, both functions (JWT verification off), dev testing with `fake-redemption.mjs`, prod
  steps, connecting from the live site, checklist items.
- Full manual pass on localhost with fake redemptions: viewer, admin, reject, close, spin, record, history, RU and EN,
  mobile.
- Prod: the streamer sets the secret, deploys both functions, runs `schema.sql` between rounds; PR, merge; connect on
  the live site; a real 1000-point redemption shows up as credits.

Commit: `Document the channel points setup`.
