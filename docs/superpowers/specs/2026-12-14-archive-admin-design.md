# Archive admin — design

## Intent
The archive (`public/data.json`) can only be changed by editing the file in the repo. The streamer wants to manage it
from the site while signed in as admin: add recording links, change a game's status, fill in the playthrough details
(tags, rating, deaths, reloads, review), and add the game being played now.
The archive must stay visible to everyone at all times, also while the free Supabase project is paused.

## Goals
- **Game modal (admin only):** a status switch (in progress / completed / dropped / planned), «+ add recording»
  (URL and an optional label; the platform badge is detected from the URL as today), and edit and delete buttons per
  recording. A «Delete game» button, behind a confirmation, removes a game added by mistake.
- **Playthrough details (game modal, admin only):** one form with a Save button. Every field is optional and can be
  cleared again:
  - **tags**: add and remove; existing tags are suggested;
  - **rating**: 1–10 in steps of 0.5, shown as today («★ 8 / 10», «★ 7.5 / 10»);
  - **deaths** and **reloads**: whole numbers, 0 or more, for the whole playthrough;
  - **review**: free text. It is the existing `notes` field, already shown in the modal, so there is one text field
    per game, not two.
- **Viewers** see the details that are filled in: deaths and reloads appear in the modal next to the rating; empty
  fields are not shown.
- **Card (admin only):** a quick status switch.
- **Archive tab (admin only):** a «+» button that adds a game: picked from the existing IGDB search (title and cover
  come from IGDB) or typed in by hand (title only, placeholder cover). A new game is «in progress» from the current month.
- Changing the status to completed or dropped sets the end of the period to the current month
  («Dec 2026 – now» → «Dec 2026»); back to in progress or planned clears it.
- Viewers see no change, and the archive, its search, filters and stats keep working when Supabase is unreachable.

## Non-goals / anti-goals
- No editing of titles, dates or covers in this change (can follow later on the same table).
- Deaths and reloads are not summed up in the stats tab yet (a later change can add that).
- The theme (`settings.theme`) stays in `data.json`.
- Anti-goal: two sources of truth. `data.json` is never written by hand or by the site once the archive lives in the
  database; it only holds a generated copy.

## Approaches considered
1. **Archive in Supabase, `data.json` as a generated snapshot** *(chosen)*: admin edits go to the database; every
   deploy exports the archive into the built `data.json`; the site reads the database and falls back to the snapshot.
2. Keep `data.json` and commit it from the site (GitHub API) on every edit. Needs a token that can write the repo,
   bypasses the PR-only rule on `main`, adds a commit and a deploy per click, and the two copies can drift apart.
3. Archive in Supabase only. Simplest, but the archive disappears whenever the free project is paused.

## Design

### Database (`supabase/schema.sql`)
- Table `archive_games`: `id uuid` (keeps today's ids), `title`, `alt_titles`, `year`, `month`, `end_year`,
  `end_month`, `status` (check: the four statuses), `tags text[]`, `links jsonb` (array of `{url, label}`),
  `cover`, `notes` (the review), `rating`, `deaths`, `reloads`, `igdb_id` (nullable), `created_at`, `updated_at`.
  Checks: `rating` (`numeric(3,1)`) null or 1–10 in steps of 0.5, `deaths` and `reloads` null or ≥ 0.
- Readable by `anon` and `authenticated`; no direct writes. Admin actions are `security definer` RPCs that check
  `is_admin()` and raise short error codes, like the round RPCs: `archive_add_game`, `archive_set_status`,
  `archive_set_details` (tags, rating, deaths, reloads, review; tags trimmed and de-duplicated, length limits on tags
  and review), `archive_add_link` (http(s) URLs only), `archive_set_link`, `archive_remove_link`, `archive_delete_game`. Each edit bumps `updated_at`.
- `supabase/archive-import.sql`: one-off, idempotent insert of the games from today's `data.json`
  (`on conflict do nothing`), run once per project. Covers stay as they are (`/uploads/...`).

### Site
- `ArchiveStore.load()` reads `archive_games` through a new `ArchiveApi`; if that fails it uses `data.json`.
  `settings` always come from `data.json`. The rest of the app keeps using `ArchiveStore.data()` unchanged, so the
  voting tab's «already in archive» check follows automatically.
- Admin controls show when `Auth.isAdmin()` is true. After a successful RPC the store updates the changed game in place.
  If the database is unreachable, the controls say so instead of failing silently.
- The IGDB search used by the voting tab is reused for adding games.
- New UI texts in `src/i18n/ru.json` and `en.json`.

### Snapshot (`.github/workflows/deploy.yml`)
- Before the build, a script exports `archive_games` with the publishable key (no new secret) and writes the games
  into `public/data.json`, keeping `settings`. If the database is unreachable, it keeps the snapshot that is live
  on the site, so a paused project never empties the archive or fails the deploy.
- **After each admin edit** the site calls a new Edge Function `archive-publish`. It checks the caller is admin and
  starts the deploy workflow (`workflow_dispatch`) with a fine-grained GitHub token that may only run Actions in this
  repo (Supabase secret `GITHUB_DISPATCH_TOKEN`). Several edits in a row collapse into one deploy through the
  workflow's existing `concurrency` group. The snapshot is fresh about 1–2 minutes after an edit.
- **Daily schedule** (`cron`) on the same workflow as a safety net. It also keeps the free Supabase project from
  pausing for inactivity.

### Tests
- `tests/db-archive.test.mjs` (PGlite): anon and viewers can read but not write; non-admins get an error from every
  RPC; admin RPCs work; status changes set and clear the end month; details can be set and cleared, and out-of-range
  values (rating 11 or 7.3, negative deaths) are refused; bad URLs are refused; the import is idempotent.
- Pure helpers (row mapping, snapshot merge) are tested with `node --test`.

## Rollout
Prod steps go into `docs/DEV_SETUP.md`: run `schema.sql`, then `archive-import.sql`; deploy `archive-publish`
(JWT verification off, it checks the caller itself); add the GitHub token secret. The streamer runs them in the
prod project.

## Left to the builder
Exact layout of the admin controls (styled like the existing filter and admin buttons), the export script's shape,
the Edge Function's error codes, and how the «+» search is laid out.
