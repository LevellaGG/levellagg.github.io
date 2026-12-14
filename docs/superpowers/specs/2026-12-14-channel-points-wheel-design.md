# Channel points wheel — design

## Intent
Today any viewer signed in with Twitch proposes one game per round for free, and the wheel weighs games by the number
of votes. The streamer wants viewers to pay for their game with Twitch channel points: the more points on a game, the
bigger its slice. The minimum stake is 3000 points. The channel is a Twitch Affiliate, so channel point rewards exist.

## Constraint that shapes everything
Twitch never lets an app or a chat bot take channel points from a viewer. Points are spent only when the viewer
redeems a reward, and a reward has a fixed cost. A chat command like `!bet 5000 Hollow Knight` cannot spend channel
points, and a viewer cannot type an amount into a reward.

So points become **credits** on the site: a reward redemption adds its cost as credits to the viewer's balance, and
on the site the viewer stakes any amount of their credits on a game.

## Decisions
- **Rewards:** four rewards, «Кредиты для колеса +1000 / +3000 / +5000 / +10000», costing 1000, 3000, 5000 and 10000
  points. A redemption adds that many credits. They skip the reward queue (fulfilled at once): points are never
  refunded, so nothing needs to be approved.
- **Credits** belong to the Twitch account, not to a site account, so a viewer can redeem before ever opening the
  site; the balance appears on the first sign-in. Unstaked credits stay on the balance for later rounds.
- **One game per viewer per round.** The first stake is at least 3000 credits; the viewer may raise it any number of
  times (any amount up to the balance). Moving the stake to another game and taking it back are not allowed.
- **Weight on the wheel = the sum of the stakes on the game.** Free votes are gone: only games with stakes are on the
  wheel. The knock-out mode keeps working with the new weights.
- **Stakes burn** when the round ends, for every game including the winner. If the admin rejects a game, the stakes on
  it go back to the viewers' balances.
- Past rounds stay as they are (their votes, winner and history).

## Approach
Chosen: **EventSub webhook into Supabase.**
- Twitch sends every redemption of the channel to a new Edge Function `twitch-eventsub`. It checks Twitch's signature
  (secret `TWITCH_EVENTSUB_SECRET`), and for redemptions of the four rewards inserts one row of credits. The redemption
  id is the primary key, so a redelivered event is never counted twice.
- One-time setup by the admin, from the site: «Подключить баллы канала». The admin signs in with Twitch again, this
  time granting the extra scopes `channel:read:redemptions channel:manage:redemptions`. The site passes the Twitch
  token it got from that sign-in to a new Edge Function `points-connect`, which creates the four rewards (if missing),
  stores their ids, and subscribes the webhook. The token is used once and never stored. Rewards created by our own
  Twitch app can later be changed or paused from the site too.
- Uses the same Twitch app as the login and `igdb-search` (`TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET`).

Rejected:
1. A chat bot with its own currency (StreamElements-style points). Not Twitch channel points, a second currency, and a
   bot that must stay connected to the chat.
2. Polling the redemption list from a cron job. Only redemptions still in the queue can be listed, so rewards could
   not skip the queue, and credits would arrive late.
3. Rewards the streamer creates by hand in the Twitch dashboard. Works for crediting, but their ids must be copied into
   the database by hand, and the site could never pause or change them.

## Data (`supabase/schema.sql`)
- `point_rewards` (reward id from Twitch, credits): the four rewards; written by `points-connect` only.
- `point_credits` (redemption id primary key, Twitch user id, Twitch login, credits, redeemed at): written by
  `twitch-eventsub` only (service role). Nobody else reads or writes it directly.
- `votes` gets `amount int` (the stake). Old rows keep `amount` null and still count as votes in old rounds.
- Clients lose their direct insert / update / delete on `votes`. A `security definer` RPC
  `place_stake(p_round, p_igdb, p_amount)` adds to the caller's stake with all checks in one transaction: signed in
  with Twitch, round open, game not rejected, same game as an existing stake, first stake ≥ 3000, amount > 0 and not
  more than the balance. Errors as short codes (`stake_too_small`, `not_enough_credits`, `stake_other_game`, …).
- `my_credits()` RPC: the caller's balance = credits of their Twitch id − all their stakes. Rejected games delete their
  votes, so those stakes come back by themselves; stakes of finished rounds stay subtracted (burned).
- `round_tally` gets `points` (sum of the stakes) next to `vote_count`; the wheel and the list sort and weigh by
  `points` in rounds that have stakes.
- The Twitch user id of a site user comes from `auth.identities` (provider `twitch`), read inside the RPCs.

## Site
- Voting tab for viewers: the balance («У тебя 7000 кредитов»), a short how-to with the reward names, the IGDB search,
  then an amount field (3000 by default) and «Поставить». With a stake: «Твоя ставка: 5000 на Hades» and «Добавить».
- The tally shows points per game instead of votes; the winner modal shows the points.
- Admin: «Подключить баллы канала» in the admin bar while not connected; afterwards its state («подключено»).
- New UI texts in `src/i18n/ru.json` and `en.json`.

## Edge Functions
- `twitch-eventsub` (JWT verification off; Twitch calls it): verifies the HMAC signature and the message age, answers
  the webhook challenge, handles revocation, inserts credits. Pure parts (signature check, event to row) in `lib.ts`.
- `points-connect` (JWT verification off, checks the caller is admin like `igdb-search` does): with the admin's Twitch
  token, creates the rewards and the EventSub subscription. Pure parts (request bodies, reward list) in `lib.ts`.

## Testing
- `tests/db-points.test.mjs` (PGlite): balance from credits and stakes; every `place_stake` rule; rejected games give
  credits back; finished rounds keep them spent; clients cannot write credits, rewards or votes directly; a redemption
  inserted twice counts once.
- `node --test` for the Edge Function libs (signature check with Twitch's documented example, event mapping) and the
  wheel weights.
- Dev: no real channel. A script `scripts/fake-redemption.mjs` sends a correctly signed redemption event to the dev
  function, so credits can be tried without spending real points. The dev project never subscribes to the real
  channel.

## Rollout
Prod steps (the streamer runs them): set `TWITCH_EVENTSUB_SECRET`, deploy both functions with JWT verification off,
run `schema.sql`, merge, then «Подключить баллы канала» on the live site. Until connected, the voting tab says that
points are not set up yet. Free voting ends with the merge, so merge between rounds.

## Non-goals
- No refunds of channel points (stakes burn; rejected stakes return as credits, not as points).
- No admin tools to grant or remove credits by hand.
- No chat commands, no chat bot.
- No changes to the archive.
