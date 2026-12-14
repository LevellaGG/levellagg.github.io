# Dev and production setup (Twitch login, suggestion rounds, channel points wheel, games archive)

The Supabase project (URL + publishable key) comes from the Angular environment files: `src/environments/environment.ts` (prod) and `src/environments/environment.development.ts` (dev/test).

- `npm start` serves the Angular app on http://localhost:8000 with the **dev/test** project; `npm run start:prod` serves it on the same port with **prod**. The project is chosen by the Angular build configuration (`development` replaces `src/environments/environment.ts` with the dev one; `development-prod` keeps `prod`). This replaces the old `window.LG_ENV` / `js/env.js` mechanism.
  Note: with `npm run start:prod`, Twitch login redirects to the **production Site URL** (the live site) unless `http://localhost:8000/**` is also added to the prod project's Redirect URLs.
- The dev config only works on `localhost` / `127.0.0.1` (`supabaseConfig` in `src/app/supabase/env.ts`). On any other host (GitHub Pages) a dev build gets no Supabase client, so the live site can never reach the test project; the production build always uses **prod**.

Production project ref: `ybsuxeviicgghipazycu`. Dev/test project ref: `wdoigvfdculiwzmuxyyj`.

## 1. Prerequisites

- Node **22.18 or newer** (the tests import `.ts` files using Node's built-in type stripping) and a clone of this repo.
- From the repo root:

```bash
npm install
npm test            # unit tests
npm start           # serves the site at http://localhost:8000 (bound to 127.0.0.1 only), dev project
npm run start:prod  # same, but with the prod project
npm run build       # production build into dist/levellag-site/browser
```

No Docker or Python needed.

## 2. Create the dev Supabase project

1. https://supabase.com/dashboard -> **New project**. Name it e.g. `levellag-dev`, pick a region, set a database password (save it somewhere).
2. Wait until the project is ready. Note the **project ref** (the part of `https://<ref>.supabase.co`).
3. **Project Settings -> API Keys**: copy the **publishable key** (`sb_publishable_...`). Never use the secret / `service_role` key in the site.
4. In `src/environments/environment.development.ts` set `supabase.url` to `https://<dev-ref>.supabase.co` and `supabase.key` to your publishable key.

## 3. Auth: Twitch provider and URLs

1. Twitch developer console (https://dev.twitch.tv/console) -> your app -> **Manage** -> **OAuth Redirect URLs** -> add (Twitch allows several, keep the prod one):

```
https://<dev-ref>.supabase.co/auth/v1/callback
```

2. Dev project: **Authentication -> Sign In / Providers -> Twitch** -> enable, paste the same Twitch **Client ID** and **Client Secret** (generate a new secret in the Twitch console if needed), save.
3. Dev project: **Authentication -> URL Configuration**:
   - Site URL: `http://localhost:8000`
   - Redirect URLs (add both):
     - `http://localhost:8000/**`
     - `http://127.0.0.1:8000/**`
4. Dev project: **Authentication -> Sign In / Providers -> Email** -> **disable** (only Twitch logins should exist). Keep **anonymous sign-ins off**. The database also refuses votes from accounts without a Twitch profile, but there is no reason to allow other sign-ups.

## 4. Database: schema and seed

Dashboard -> **SQL Editor** -> **New query**. Paste the whole file, **Run**:

1. `supabase/schema.sql` (idempotent, safe to re-run).
2. `supabase/archive-import.sql` (copies the games of `public/data.json` into `archive_games`; safe to re-run, it
   skips games that are already there). Dev and prod.
3. `supabase/seed.sql` (sample rounds with stakes, fake viewers with credits, **dev only**).

> **WARNING: `supabase/seed.sql` and `supabase/reset.sql` are for the DEV project ONLY.**
> `reset.sql` is destructive and deletes round data. **Never run either of them in production** (`ybsuxeviicgghipazycu`). Check the project name in the dashboard header before pressing Run.

## 5. Edge Function `igdb-search`

The function lives in `supabase/functions/igdb-search/` (`index.ts` imports `./lib.ts`). `supabase/functions/package.json` exists only for local Node tests, ignore it for deploy.

**Secrets first.** Dashboard -> **Edge Functions -> Secrets** (or **Manage secrets**) -> add:

| Name | Value |
| --- | --- |
| `TWITCH_CLIENT_ID` | Client ID of the Twitch app |
| `TWITCH_CLIENT_SECRET` | Client Secret of the Twitch app |

Deploy it with **JWT verification OFF**. The function checks the caller itself: it reads `Authorization: Bearer <token>`, validates the token with `auth.getUser` and answers `401 {"error":"unauthorized"}` if it is missing or invalid. (The gateway's JWT check can reject every request made with the new `sb_publishable_...` keys, so do not rely on it.) The site sends the signed-in user's token automatically (`supabase.functions.invoke`).

**Option A: Dashboard**

1. **Edge Functions -> Deploy a new function -> Via Editor**.
2. Function name: `igdb-search`.
3. Create two files in the editor: `index.ts` and `lib.ts`, and paste the exact contents of the repo files `supabase/functions/igdb-search/index.ts` and `lib.ts`.
4. **Deploy**.
5. Open the function -> **Details / Settings** -> untick **Enforce JWT verification** (Verify JWT) -> save.

**Option B: CLI** (from the repo root)

```bash
npx supabase login
npx supabase functions deploy igdb-search --no-verify-jwt --project-ref <dev-ref>
```

Use `--project-ref ybsuxeviicgghipazycu` for production.

## 6. Become admin

1. `npm start`, open http://localhost:8000, open the «Выбор игры» tab and **sign in with Twitch** once. A profile is created from your Twitch identity on login.
2. In the SQL Editor, find your profile name if unsure:

```sql
select id, twitch_name from public.profiles;
```

3. Make yourself admin:

```sql
insert into public.admins(user_id)
select id from public.profiles where twitch_name = '<your twitch name>'
on conflict do nothing;
```

4. Reload the site: admin controls appear.

To test as a regular viewer, remove yourself temporarily:

```sql
delete from public.admins where user_id = (select id from public.profiles where twitch_name = '<your twitch name>');
```

## 7. Run locally

```bash
npm start
```

Open http://localhost:8000 and the «Выбор игры» tab (use `http://localhost:8000`, matching the Redirect URLs configured above).

## 8. Reset test data (dev only)

SQL Editor: run `supabase/reset.sql`, then `supabase/seed.sql` again. **DEV ONLY, never in prod.**

## 9. Production checklist

Same steps as 3, 5 and 6, on project `ybsuxeviicgghipazycu`, **without seed or reset**:

- [ ] Twitch console: prod callback `https://ybsuxeviicgghipazycu.supabase.co/auth/v1/callback` is in OAuth Redirect URLs.
- [ ] Authentication -> Providers -> Twitch enabled (already done).
- [ ] Authentication -> Sign In / Providers -> **Email: disabled**; **anonymous sign-ins: off**.
- [ ] Authentication -> URL Configuration: Site URL `https://levellagg.github.io/`; Redirect URLs include `https://levellagg.github.io/**`.
- [ ] SQL Editor: `supabase/schema.sql`, then `supabase/archive-import.sql` (no seed, no reset).
- [ ] Edge Function secrets set and `igdb-search` deployed with **JWT verification OFF** (`--no-verify-jwt` or "Enforce JWT verification" unticked); the function checks the user token itself.
- [ ] Channel points (section 11): `TWITCH_EVENTSUB_SECRET` set, `twitch-eventsub` and `points-connect` deployed with
      **JWT verification OFF**, then «Подключить» on the live site.
- [ ] Log in once on the live site, then make yourself admin (step 6 SQL).
- [ ] Prod key in `src/environments/environment.ts` is the publishable key, not the secret key.
- [ ] Open the first real round as admin.

## 10. Games archive

The archive lives in `public.archive_games`. Anyone can read it; only admins change it, through the `archive_*`
functions in `schema.sql` (status, recordings, playthrough details, adding and deleting games).

- **Admin controls** (signed in as admin): a status picker on every card; at the bottom of the game modal an admin
  block with the status, recordings (add, edit ✎, remove ✕), the playthrough form (tags, rating 1–10 with halves,
  deaths, reloads, review) and «Delete game»; «+ Add game» above the years (IGDB search, or the title alone).
- **`public/data.json` is a copy.** The site shows it at once and swaps in the database games when they arrive; if
  the database is unreachable the copy stays on screen and the admin controls are off. The deploy writes a fresh copy
  from the database before every build (`scripts/export-archive.mjs`) and also runs daily at 04:17 UTC, so the copy is
  at most a day behind. The committed `public/data.json` only holds the site settings (theme) and the last resort
  games; it is not updated by the deploy.
- **Copy looks stale:** **Actions -> Deploy to GitHub Pages -> Run workflow**. The log line `archive: N games from the
  database` says where the games came from (`live site` or `committed` means the database did not answer).
- **Try the export locally:** `node scripts/export-archive.mjs --dev` writes the dev games into `public/data.json`;
  undo with `git checkout public/data.json`.

## 11. Channel points wheel

Viewers stake **credits** (called «бибки» on the site) on games; the wheel weighs each game by the credits on it.
Credits come from four channel point rewards («Бибки для колеса +1000 / +3000 / +5000 / +10000»): a redemption adds
its cost as credits to the viewer's Twitch account. «Подключить» renames rewards made under an older title. Twitch never lets an app take channel points, so this is the only way in. Design:
`docs/superpowers/specs/2026-12-14-channel-points-wheel-design.md`.

- **Rules** (`place_stake` in `schema.sql`): one game per viewer per round; the first stake is at least the minimum stake, then
  any amount can be added; no withdrawing or moving. Removing a game (`remove_game`: the admin until the round is done, its author — whoever
  staked on it first — while it is open) gives every stake on it back, and the game can be proposed again; when the round ends
  (the result is recorded) all its stakes burn. Unstaked credits stay for later rounds.
- **Minimum stake:** 3000 by default; the admin changes it in the admin panel («Минимальная ставка», `set_min_stake`).
  It counts for first stakes from then on; stakes already placed stay and can still be raised by any amount.
- **Data:** `point_rewards` (the four rewards) and `point_credits` (one row per redemption) are reachable by the
  service role only; `point_settings` (the minimum stake) can be read by anyone. Rounds from before the stakes keep their votes and are still weighed by votes.

**Secret.** Edge Functions -> Secrets -> add `TWITCH_EVENTSUB_SECRET`: a random string of 10–100 characters, a
different one per project, e.g. from PowerShell:

```powershell
$b = New-Object byte[] 24; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ($b | % { $_.ToString('x2') }) -join ''
```

**Functions.** Deploy both like `igdb-search` (section 5), each with its own `index.ts` and `lib.ts`, with **JWT
verification OFF**:

- `twitch-eventsub`: Twitch calls it for every redemption. It checks Twitch's signature (made with the secret), drops
  messages older than 10 minutes and writes one `point_credits` row per redemption of our rewards. A check:
  `curl -X POST https://<ref>.supabase.co/functions/v1/twitch-eventsub -d '{}'` answers **403**.
- `points-connect`: called by the admin's «Подключить» / «Отключить». It needs `TWITCH_CLIENT_ID` and
  `TWITCH_CLIENT_SECRET` of the **same Twitch app as the Twitch login** (rewards belong to the app that made them).
  An anonymous call answers **401 `{"error":"unauthorized"}`**.

**Connect.** As admin, «Выбор игры» -> admin panel -> «Баллы канала» -> **«Подключить»**. The site signs in with Twitch
again, asking for `channel:read:redemptions channel:manage:redemptions` (Authorize), then the function makes the four
rewards (or reuses the ones it made before, also from the other project), stores them, subscribes the webhook and
switches the rewards on. The Twitch token is used once and not stored. «Отключить» hides the rewards from the channel
and removes this project's subscription; viewers keep their credits.

**Dev testing.** Connecting the dev project to the real channel puts the rewards on the channel for everyone, so do it
off stream and «Отключить» afterwards. Without the channel, send fake redemptions to the dev function (the script
refuses the live project):

```powershell
$env:TWITCH_EVENTSUB_SECRET = '<the dev secret>'
node scripts/fake-redemption.mjs --verify
node scripts/fake-redemption.mjs --reward <reward id> --user <twitch user id> --login <twitch login>
```

The reward id must be in `point_rewards` of the dev project (`select * from public.point_rewards;`, or insert a test
one); the Twitch user id of a site user is `select provider_id from auth.identities where provider = 'twitch';`.

**Going live** (between rounds: from the moment `schema.sql` runs in prod, the old free voting stops working):

1. Prod Edge Functions -> Secrets: `TWITCH_EVENTSUB_SECRET` (a new one, not the dev one).
2. Deploy `twitch-eventsub` and `points-connect` to prod, JWT verification off; check the 403 / 401 answers above.
3. Prod SQL Editor: `supabase/schema.sql`.
4. Merge the pull request; wait for the deploy.
5. On the live site as admin: «Подключить», then redeem «+1000» on the channel and check that 1000 credits show up in
   «Выбор игры».

**Troubleshooting.**

- **Credits do not arrive:** Edge Functions -> `twitch-eventsub` -> Logs. 403s mean the secret differs from the one
  the subscription was made with: «Отключить», then «Подключить» again. No calls at all: «Подключить» again (a failed
  subscription is replaced).
- **«разные приложения Twitch»:** `TWITCH_CLIENT_ID` of the functions is not the Twitch app of the login.
- **«уже есть награда с таким названием»:** a reward named «Бибки для колеса +…» was made by hand on the channel;
  delete or rename it in the Twitch dashboard, then «Подключить».
- **«Баллы канала: подключены» in dev while nothing is on the channel:** test rewards inserted by hand count too;
  `delete from public.point_rewards where reward_id like 'dev-%';`

## End-to-end checklist (on localhost)

Signed out:
- [ ] List of the seeded round is visible, sign-in prompt shown, no admin controls.

Viewer (non-admin second Twitch account, or temporarily remove yourself from `admins`; credits from
`scripts/fake-redemption.mjs`):
- [ ] The balance shows the bibki, in the header next to the name too.
- [ ] Search "hollow" returns covers; «Выбрать» opens the stake card.
- [ ] 1000 as a first stake shows «от 3 000» and the button is off; 3000 stakes, the game appears with its points.
- [ ] «Добавить» raises the stake; other games show «Ставка на другой игре».
- [ ] «Поддержать» on another viewer's game adds to its points.
- [ ] «Удалить мою игру» on the viewer's own game asks first, removes it and gives every stake on it back.
- [ ] "Atomic Heart" shows "уже в архиве".

Admin:
- [ ] ✕ on a game removes it and gives its stakes back; the game can be proposed again.
- [ ] «Баллы канала»: «Подключить» / «Отключить» change the rewards on the channel (off stream).
- [ ] «Минимальная ставка» 1000 -> «Сохранить»: the viewer's hint says «от 1 000», a quick «1 000» appears.
- [ ] Closing the round removes search for viewers.
- [ ] Slices follow the points; spin lands on a slice matching the result modal, which shows the points.
- [ ] "Записать результат" marks the round done and history shows it; the stakes are spent.

Look and feel:
- [ ] Both themes (pink / green) look right.
- [ ] Mobile width (~380 px) is usable.
- [ ] Archive tabs and search work.

Archive (admin):
- [ ] «+ Add game» finds a game on IGDB and adds it; the modal opens; adding by title alone works.
- [ ] The card status picker changes the status; completed/dropped set the end month.
- [ ] Recordings: add, edit and remove; a bad link shows an error.
- [ ] The playthrough form saves tags, rating (7.5), deaths, reloads and the review; viewers see them in the modal.
- [ ] «Delete game» asks first, then removes the game.
- [ ] With a wrong Supabase URL in `environment.development.ts` the archive still shows (from `data.json`) and the
      admin controls are off.

## Deploy

The live site (https://levellagg.github.io/) is built and published by GitHub Actions (`.github/workflows/deploy.yml`) on every push to `main` (or manually via **Actions -> Deploy to GitHub Pages -> Run workflow**). The workflow runs `npm ci`, `npm test`, `node scripts/export-archive.mjs` (the archive copy, see section 10) and `npm run build`, then publishes `dist/levellag-site/browser`. It also runs daily at 04:17 UTC to refresh the archive copy.

Every pull request into `main` is checked by `.github/workflows/pr-check.yml`: the same `npm ci`, `npm test` and `npm run build`, without deploying. To block merging a PR whose check fails, add a branch protection rule (or ruleset) for `main` in **Settings -> Branches** that requires the **PR check / build** status check.

- One-time setup: **Settings -> Pages -> Build and deployment -> Source: GitHub Actions**.
- The production build uses base href `/` and the prod Supabase project.
- Rollback of the cutover merge needs both steps: (1) revert the merge commit on `main`; this also deletes `deploy.yml`, so no workflow redeploys anything. (2) Switch **Settings -> Pages -> Source** back to **Deploy from a branch** (`main`, root). Step 2 is what actually restores the old static site.

## Troubleshooting

- **Login returns to the site but shows signed out:** the URL you used is not in Authentication -> URL Configuration -> Redirect URLs (check `localhost` vs `127.0.0.1`, and the `/**` suffix). Also confirm the Twitch callback URL matches the project ref.
- **Game search returns an error:** check the secrets `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET` are set, the function `igdb-search` is deployed (both `index.ts` and `lib.ts`), and read logs in Dashboard -> Edge Functions -> `igdb-search` -> Logs.
- **Search fails with 401 / "Войди через Twitch":** the request had no valid user token. Sign out and sign in again (expired session). If it fails for everyone, check the function was deployed with JWT verification **off** (a 401 from the gateway has no `{"error":"unauthorized"}` body, the function's own 401 does) and that it runs in the same project as the site's environment file (a dev token is invalid in prod).
- **"Приём игр закрыт":** there is no open round. Open one as admin.
- **Everything times out / project unreachable:** free Supabase projects pause after inactivity. Open the dashboard and click **Restore project**.
