-- Game suggestion rounds + spinning wheel: database schema.
-- Paste into the Supabase SQL Editor and run. Safe to re-run (idempotent).
-- Relies on Supabase-provided auth.users, auth.uid() and roles anon/authenticated.

-- ===================================================================
-- Tables
-- ===================================================================

create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  twitch_name text,
  avatar_url  text,
  updated_at  timestamptz not null default now()
);

create table if not exists public.admins (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);

-- Local cache of IGDB games. Only written by the igdb-search Edge Function
-- (service role), so votes can only reference games that came from IGDB.
create table if not exists public.games (
  igdb_id      bigint primary key,
  name         text not null,
  cover_url    text,
  release_year int,
  platforms    text[],
  fetched_at   timestamptz not null default now()
);

create table if not exists public.rounds (
  id             bigserial primary key,
  title          text,
  status         text not null default 'open'
                 constraint rounds_status_check check (status in ('open', 'closed', 'done')),
  opened_at      timestamptz not null default now(),
  closed_at      timestamptz,
  winner_igdb_id bigint references public.games (igdb_id),
  spun_at        timestamptz,
  created_by     uuid
);

-- At most one open round at a time.
create unique index if not exists one_open_round on public.rounds ((true)) where status = 'open';

create table if not exists public.votes (
  round_id   bigint not null references public.rounds (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  igdb_id    bigint not null references public.games (igdb_id),
  created_at timestamptz not null default now(),
  constraint votes_pkey primary key (round_id, user_id)
);

create index if not exists votes_round_game_idx on public.votes (round_id, igdb_id);

-- The stake in credits (channel points wheel). Votes from before the stakes have none.
alter table public.votes add column if not exists amount int;
alter table public.votes drop constraint if exists votes_amount_positive;
alter table public.votes add constraint votes_amount_positive check (amount is null or amount > 0);
create index if not exists votes_user_idx on public.votes (user_id);

-- The channel point rewards that give credits. Written by the points-connect Edge Function only.
create table if not exists public.point_rewards (
  reward_id  text primary key,
  credits    int not null constraint point_rewards_credits_positive check (credits > 0),
  created_at timestamptz not null default now()
);

-- One row per redemption of a reward: credits for a Twitch account (it may never have signed in).
-- Written by the twitch-eventsub Edge Function only; the redemption id makes a redelivered event count once.
create table if not exists public.point_credits (
  redemption_id  text primary key,
  twitch_user_id text not null,
  twitch_login   text,
  reward_id      text,
  credits        int not null constraint point_credits_credits_positive check (credits > 0),
  redeemed_at    timestamptz not null
);

create index if not exists point_credits_user_idx on public.point_credits (twitch_user_id);

-- Channel points settings: one row. min_stake: the smallest first stake on a game (set by the admin).
create table if not exists public.point_settings (
  id         boolean primary key default true constraint point_settings_one_row check (id),
  min_stake  int not null default 3000
             constraint point_settings_min_stake_range check (min_stake between 1 and 1000000),
  updated_at timestamptz not null default now()
);

insert into public.point_settings (id) values (true) on conflict (id) do nothing;

create table if not exists public.round_rejections (
  round_id    bigint not null references public.rounds (id) on delete cascade,
  igdb_id     bigint not null references public.games (igdb_id),
  rejected_by uuid,
  created_at  timestamptz not null default now(),
  primary key (round_id, igdb_id)
);

-- ===================================================================
-- Profiles: filled from the Twitch identity (auth.identities.identity_data).
-- Not from auth.users.raw_user_meta_data: users can edit that themselves via
-- supabase.auth.updateUser({ data }), which would let them forge their name.
-- ===================================================================

-- Earlier versions of this file used a trigger on auth.users; remove it.
drop trigger if exists on_auth_user_saved on auth.users;
drop function if exists public.handle_auth_user_saved();

create or replace function public.handle_twitch_identity_saved()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  meta jsonb := coalesce(new.identity_data, '{}'::jsonb);
begin
  insert into public.profiles (id, twitch_name, avatar_url, updated_at)
  values (
    new.user_id,
    coalesce(meta->>'nickname', meta->>'name', meta->>'full_name', meta->>'preferred_username'),
    coalesce(meta->>'avatar_url', meta->>'picture'),
    now()
  )
  on conflict (id) do update
    set twitch_name = excluded.twitch_name,
        avatar_url  = excluded.avatar_url,
        updated_at  = excluded.updated_at;
  return new;
end;
$$;

drop trigger if exists on_twitch_identity_saved on auth.identities;
create trigger on_twitch_identity_saved
  after insert or update on auth.identities
  for each row
  when (new.provider = 'twitch')
  execute function public.handle_twitch_identity_saved();

-- ===================================================================
-- is_admin()
-- ===================================================================

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- ===================================================================
-- Privileges: clients only read, and not the credits or rewards. Stakes are
-- written by place_stake() (security definer), which checks the balance.
-- (Supabase grants everything to anon/authenticated by default; revoke it.)
-- ===================================================================

revoke all on public.profiles, public.admins, public.games, public.rounds,
              public.votes, public.round_rejections,
              public.point_rewards, public.point_credits, public.point_settings
  from anon, authenticated;

grant select on public.profiles, public.games, public.rounds,
                public.votes, public.round_rejections, public.point_settings
  to anon, authenticated;

revoke all on sequence public.rounds_id_seq from anon, authenticated;

-- service_role (used only server-side, e.g. the igdb-search Edge Function that
-- upserts into games) bypasses RLS but still needs table privileges. Newer
-- Supabase projects no longer grant them automatically, so grant explicitly.
grant select, insert, update, delete on public.profiles, public.admins, public.games,
      public.rounds, public.votes, public.round_rejections,
      public.point_rewards, public.point_credits, public.point_settings
  to service_role;
grant usage, select on sequence public.rounds_id_seq to service_role;

revoke all on function public.handle_twitch_identity_saved() from public, anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- ===================================================================
-- Row level security
-- ===================================================================

alter table public.profiles         enable row level security;
alter table public.admins           enable row level security;
alter table public.games            enable row level security;
alter table public.rounds           enable row level security;
alter table public.votes            enable row level security;
alter table public.round_rejections enable row level security;

-- Public read (anon + authenticated). No policy on admins: clients see nothing.
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to anon, authenticated using (true);

drop policy if exists games_read on public.games;
create policy games_read on public.games for select to anon, authenticated using (true);

drop policy if exists rounds_read on public.rounds;
create policy rounds_read on public.rounds for select to anon, authenticated using (true);

drop policy if exists votes_read on public.votes;
create policy votes_read on public.votes for select to anon, authenticated using (true);

drop policy if exists round_rejections_read on public.round_rejections;
create policy round_rejections_read on public.round_rejections for select to anon, authenticated using (true);

-- Votes have no client write policies: stakes go through place_stake().
-- Earlier versions let clients insert, move and delete their own vote; remove that.
drop policy if exists votes_insert on public.votes;
drop policy if exists votes_update on public.votes;
drop policy if exists votes_delete on public.votes;
drop trigger if exists votes_touch_created_at on public.votes;
drop function if exists public.votes_touch_created_at();

-- Credits and rewards: RLS on and no policies, so only the service role reaches them.
alter table public.point_rewards enable row level security;
alter table public.point_credits enable row level security;

-- The settings are public; only set_min_stake() changes them.
alter table public.point_settings enable row level security;
drop policy if exists point_settings_read on public.point_settings;
create policy point_settings_read on public.point_settings for select to anon, authenticated using (true);

-- ===================================================================
-- Admin RPCs (called via supabase.rpc). Clients have no write grants on
-- rounds / round_rejections, so these run as security definer and check
-- is_admin() themselves. Errors are raised with short codes as the message
-- (not_admin, round_not_found, round_already_open, round_not_open,
-- round_not_closed, round_done, no_votes_for_game) for the frontend to match.
-- ===================================================================

create or replace function public.open_round(p_title text)
returns public.rounds
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rounds;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  if exists (select 1 from public.rounds where status = 'open') then
    raise exception 'round_already_open';
  end if;
  insert into public.rounds (title, status, created_by)
  values (nullif(btrim(p_title), ''), 'open', auth.uid())
  returning * into r;
  return r;
exception
  when unique_violation then  -- lost a race against another open_round
    raise exception 'round_already_open';
end;
$$;

create or replace function public.close_round(p_round bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  st text;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  select status into st from public.rounds where id = p_round for update;
  if not found then
    raise exception 'round_not_found';
  end if;
  if st <> 'open' then
    raise exception 'round_not_open';
  end if;
  update public.rounds set status = 'closed', closed_at = now() where id = p_round;
end;
$$;

create or replace function public.reopen_round(p_round bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  st text;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  select status into st from public.rounds where id = p_round for update;
  if not found then
    raise exception 'round_not_found';
  end if;
  if st = 'done' then
    raise exception 'round_done';
  end if;
  if st <> 'closed' then
    raise exception 'round_not_closed';
  end if;
  if exists (select 1 from public.rounds where status = 'open') then
    raise exception 'round_already_open';
  end if;
  update public.rounds set status = 'open', closed_at = null where id = p_round;
exception
  when unique_violation then
    raise exception 'round_already_open';
end;
$$;

-- Reject a game in an open or closed round: records the rejection and deletes
-- its votes, so those voters can pick something else and get their stakes back.
create or replace function public.reject_game(p_round bigint, p_igdb bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  st text;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  select status into st from public.rounds where id = p_round for update;
  if not found then
    raise exception 'round_not_found';
  end if;
  if st = 'done' then
    raise exception 'round_done';
  end if;
  insert into public.round_rejections (round_id, igdb_id, rejected_by)
  values (p_round, p_igdb, auth.uid())
  on conflict (round_id, igdb_id) do nothing;
  delete from public.votes where round_id = p_round and igdb_id = p_igdb;
end;
$$;

-- Remove a game from a round: every stake on it comes back (credits are counted from the stakes), and unlike
-- reject_game it can be proposed again. The admin removes any game until the round is done; the author (whoever
-- staked on it first) removes their own while the round is open.
create or replace function public.remove_game(p_round bigint, p_igdb bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  st text;
  author uuid;
begin
  if auth.uid() is null then
    raise exception 'unauthorized';
  end if;
  select status into st from public.rounds where id = p_round for update;
  if not found then
    raise exception 'round_not_found';
  end if;
  if st = 'done' then
    raise exception 'round_done';
  end if;
  select v.user_id into author
    from public.votes v
   where v.round_id = p_round and v.igdb_id = p_igdb
   order by v.created_at, v.user_id
   limit 1;
  if not found then
    raise exception 'game_not_found';
  end if;
  if not public.is_admin() then
    if author is distinct from auth.uid() then
      raise exception 'not_allowed';
    end if;
    if st <> 'open' then
      raise exception 'round_not_open';
    end if;
  end if;
  delete from public.votes where round_id = p_round and igdb_id = p_igdb;
end;
$$;

-- Record the wheel result: round must be closed and the game must have votes in it.
create or replace function public.set_round_winner(p_round bigint, p_igdb bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  st text;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  select status into st from public.rounds where id = p_round for update;
  if not found then
    raise exception 'round_not_found';
  end if;
  if st = 'done' then
    raise exception 'round_done';
  end if;
  if st <> 'closed' then
    raise exception 'round_not_closed';
  end if;
  if not exists (select 1 from public.votes where round_id = p_round and igdb_id = p_igdb) then
    raise exception 'no_votes_for_game';
  end if;
  update public.rounds
     set status = 'done', winner_igdb_id = p_igdb, spun_at = now()
   where id = p_round;
end;
$$;

-- Postgres grants EXECUTE to PUBLIC by default (Supabase also to anon/authenticated).
revoke all on function public.open_round(text)                from public, anon, authenticated;
revoke all on function public.close_round(bigint)             from public, anon, authenticated;
revoke all on function public.reopen_round(bigint)            from public, anon, authenticated;
revoke all on function public.reject_game(bigint, bigint)     from public, anon, authenticated;
revoke all on function public.remove_game(bigint, bigint)     from public, anon, authenticated;
revoke all on function public.set_round_winner(bigint, bigint) from public, anon, authenticated;
grant execute on function public.open_round(text)                to authenticated;
grant execute on function public.close_round(bigint)             to authenticated;
grant execute on function public.reopen_round(bigint)            to authenticated;
grant execute on function public.reject_game(bigint, bigint)     to authenticated;
grant execute on function public.remove_game(bigint, bigint)     to authenticated;
grant execute on function public.set_round_winner(bigint, bigint) to authenticated;

-- ===================================================================
-- Channel points wheel. A reward redemption on Twitch adds credits to the
-- viewer's Twitch account (point_credits); on the site the viewer stakes
-- credits on one game per round (votes.amount). Balance = credits - stakes:
-- a rejected game deletes its votes, so its stakes come back; stakes of
-- finished rounds stay subtracted (they burn). Errors are short codes, as above.
-- ===================================================================

-- The Twitch user id of the caller (null without a Twitch sign-in).
create or replace function public.my_twitch_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select i.provider_id from auth.identities i
   where i.user_id = auth.uid() and i.provider = 'twitch'
   order by i.updated_at desc nulls last
   limit 1;
$$;

-- The caller's credits that are not staked.
create or replace function public.my_credits()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select sum(c.credits) from public.point_credits c
                    where c.twitch_user_id = public.my_twitch_id()), 0)
       - coalesce((select sum(v.amount) from public.votes v
                    where v.user_id = auth.uid()), 0);
$$;

-- The smallest first stake on a game
create or replace function public.points_min_stake()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select min_stake from public.point_settings where id), 3000);
$$;

-- Stake p_amount credits on a game, or add them to the caller's stake on it.
-- One game per viewer per round; the first stake is at least points_min_stake().
create or replace function public.place_stake(p_round bigint, p_igdb bigint, p_amount int)
returns public.votes
language plpgsql
security definer
set search_path = public
as $$
declare
  tid  text := public.my_twitch_id();
  mine public.votes;
  v    public.votes;
begin
  if tid is null or not exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'unauthorized';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'bad_amount';
  end if;
  -- one stake at a time per Twitch account, so two at once cannot spend the same credits
  perform pg_advisory_xact_lock(hashtext('place_stake:' || tid));
  -- the round cannot be closed while a stake is being placed
  perform 1 from public.rounds where id = p_round and status = 'open' for share;
  if not found then
    raise exception 'round_not_open';
  end if;
  if not exists (select 1 from public.games where igdb_id = p_igdb) then
    raise exception 'game_not_found';
  end if;
  if exists (select 1 from public.round_rejections where round_id = p_round and igdb_id = p_igdb) then
    raise exception 'game_rejected';
  end if;
  select * into mine from public.votes where round_id = p_round and user_id = auth.uid();
  if found and mine.igdb_id <> p_igdb then
    raise exception 'stake_other_game';
  end if;
  -- the minimum is for the first stake; a stake once placed can be raised by any amount
  if coalesce(mine.amount, 0) = 0 and p_amount < public.points_min_stake() then
    raise exception 'stake_too_small';
  end if;
  if public.my_credits() < p_amount then
    raise exception 'not_enough_credits';
  end if;
  if mine.round_id is null then
    insert into public.votes (round_id, user_id, igdb_id, amount)
    values (p_round, auth.uid(), p_igdb, p_amount)
    returning * into v;
  else
    update public.votes set amount = coalesce(amount, 0) + p_amount
     where round_id = p_round and user_id = auth.uid()
    returning * into v;
  end if;
  return v;
end;
$$;

-- The admin sets the minimum stake; stakes already placed stay as they are.
create or replace function public.set_min_stake(p_min int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  if p_min is null or p_min < 1 or p_min > 1000000 then
    raise exception 'bad_amount';
  end if;
  update public.point_settings set min_stake = p_min, updated_at = now() where id;
end;
$$;

-- Whether the channel point rewards are set up (the site shows how to get credits).
create or replace function public.points_connected()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.point_rewards);
$$;

revoke all on function public.my_twitch_id()                    from public, anon, authenticated;
revoke all on function public.my_credits()                      from public, anon, authenticated;
revoke all on function public.place_stake(bigint, bigint, int)  from public, anon, authenticated;
revoke all on function public.points_connected()                from public, anon, authenticated;
revoke all on function public.points_min_stake()                from public, anon, authenticated;
revoke all on function public.set_min_stake(int)                from public, anon, authenticated;
grant execute on function public.my_credits()                     to authenticated;
grant execute on function public.place_stake(bigint, bigint, int) to authenticated;
grant execute on function public.points_connected()               to anon, authenticated;
grant execute on function public.set_min_stake(int)               to authenticated;

-- ===================================================================
-- round_tally: votes and staked points per round + game, with game info and
-- the first voter.
-- security_invoker: evaluated with the caller's rights (plain public reads).
-- ===================================================================

create or replace view public.round_tally
with (security_invoker = true)
as
with ranked as (
  select v.round_id, v.igdb_id, v.user_id, v.created_at,
         count(*) over (partition by v.round_id, v.igdb_id) as vote_count,
         sum(coalesce(v.amount, 0)) over (partition by v.round_id, v.igdb_id) as points,
         row_number() over (partition by v.round_id, v.igdb_id
                            order by v.created_at, v.user_id) as rn
    from public.votes v
)
select r.round_id,
       r.igdb_id,
       g.name,
       g.cover_url,
       g.release_year,
       g.platforms,
       r.vote_count,
       p.twitch_name as first_name,
       p.avatar_url  as first_avatar,
       r.created_at  as first_at,
       r.points,
       r.user_id     as first_user_id
  from ranked r
  join public.games g on g.igdb_id = r.igdb_id
  left join public.profiles p on p.id = r.user_id
 where r.rn = 1;

revoke all on public.round_tally from anon, authenticated;
grant select on public.round_tally to anon, authenticated;

-- ===================================================================
-- Backfill: profiles for Twitch users who logged in before this schema
-- existed (the identity trigger only fires on later inserts/updates).
-- ===================================================================

insert into public.profiles (id, twitch_name, avatar_url, updated_at)
select distinct on (i.user_id)
       i.user_id,
       coalesce(i.identity_data->>'nickname', i.identity_data->>'name',
                i.identity_data->>'full_name', i.identity_data->>'preferred_username'),
       coalesce(i.identity_data->>'avatar_url', i.identity_data->>'picture'),
       now()
  from auth.identities i
 where i.provider = 'twitch'
 order by i.user_id, i.updated_at desc nulls last
on conflict (id) do update
  set twitch_name = excluded.twitch_name,
      avatar_url  = excluded.avatar_url,
      updated_at  = excluded.updated_at;

-- ===================================================================
-- Archive of played games (the «Games» tab). Clients only read it; the
-- admin RPCs below write it. public/data.json is a snapshot of this table
-- that the deploy regenerates, so the archive stays visible while the
-- project is paused. Errors are raised with short codes as the message
-- (not_admin, archive_game_not_found, archive_bad_value, archive_bad_url).
-- ===================================================================

create table if not exists public.archive_games (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  alt_titles text,
  year       int not null,
  month      int constraint archive_games_month_check check (month between 1 and 12),
  end_year   int,
  end_month  int constraint archive_games_end_month_check check (end_month between 1 and 12),
  status     text not null
             constraint archive_games_status_check
             check (status in ('completed', 'in_progress', 'dropped', 'planned')),
  tags       text[] not null default '{}',
  links      jsonb not null default '[]'::jsonb,  -- [{url, label?}]
  cover      text,
  notes      text,                                -- the review
  rating     numeric(3, 1)
             constraint archive_games_rating_check
             check (rating is null or (rating between 1 and 10 and rating * 2 = trunc(rating * 2))),
  deaths     int constraint archive_games_deaths_check check (deaths is null or deaths >= 0),
  reloads    int constraint archive_games_reloads_check check (reloads is null or reloads >= 0),
  igdb_id    bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

revoke all on public.archive_games from anon, authenticated;
grant select on public.archive_games to anon, authenticated;
grant select, insert, update, delete on public.archive_games to service_role;

alter table public.archive_games enable row level security;

drop policy if exists archive_games_read on public.archive_games;
create policy archive_games_read on public.archive_games for select to anon, authenticated using (true);

-- New game: in progress from the current month. The cover, if any, must be an http(s) URL.
create or replace function public.archive_add_game(p_title text, p_igdb_id bigint, p_cover text)
returns public.archive_games
language plpgsql
security definer
set search_path = public
as $$
declare
  t text := btrim(coalesce(p_title, ''));
  c text := nullif(btrim(coalesce(p_cover, '')), '');
  g public.archive_games;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  if t = '' or length(t) > 200 then
    raise exception 'archive_bad_value';
  end if;
  if c is not null and c !~* '^https?://[^[:space:]]+$' then
    raise exception 'archive_bad_url';
  end if;
  insert into public.archive_games (title, year, month, status, igdb_id, cover)
  values (t, extract(year from now())::int, extract(month from now())::int, 'in_progress', p_igdb_id, c)
  returning * into g;
  return g;
end;
$$;

-- Completed / dropped end the playthrough in the current month (an earlier end
-- is kept when switching between the two); in progress / planned clear the end.
create or replace function public.archive_set_status(p_id uuid, p_status text)
returns public.archive_games
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.archive_games;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  if p_status is null or p_status not in ('completed', 'in_progress', 'dropped', 'planned') then
    raise exception 'archive_bad_value';
  end if;
  update public.archive_games
     set end_year  = case when p_status in ('completed', 'dropped') then
                       case when status in ('completed', 'dropped') and end_year is not null
                            then end_year else extract(year from now())::int end end,
         end_month = case when p_status in ('completed', 'dropped') then
                       case when status in ('completed', 'dropped') and end_year is not null
                            then end_month else extract(month from now())::int end end,
         status     = p_status,
         updated_at = now()
   where id = p_id
  returning * into g;
  if not found then
    raise exception 'archive_game_not_found';
  end if;
  return g;
end;
$$;

-- When the game was played: the start month and, for a completed or dropped game, the end month (a month may be
-- unknown). The start year is the year the archive lists the game under.
create or replace function public.archive_set_period(
  p_id uuid, p_year int, p_month int, p_end_year int, p_end_month int)
returns public.archive_games
language plpgsql
security definer
set search_path = public
as $$
declare
  st text;
  max_year int := extract(year from now())::int + 1;
  g public.archive_games;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  select status into st from public.archive_games where id = p_id;
  if not found then
    raise exception 'archive_game_not_found';
  end if;
  if p_year is null or p_year not between 2000 and max_year
     or (p_month is not null and p_month not between 1 and 12) then
    raise exception 'archive_bad_value';
  end if;
  if st in ('completed', 'dropped') then
    if p_end_year is null or p_end_year not between 2000 and max_year
       or (p_end_month is not null and p_end_month not between 1 and 12)
       or p_end_year < p_year
       or (p_end_year = p_year and p_month is not null and p_end_month is not null and p_end_month < p_month) then
      raise exception 'archive_bad_value';
    end if;
  elsif p_end_year is not null or p_end_month is not null then
    raise exception 'archive_bad_value';
  end if;
  update public.archive_games
     set year = p_year, month = p_month, end_year = p_end_year, end_month = p_end_month, updated_at = now()
   where id = p_id
  returning * into g;
  return g;
end;
$$;

-- Playthrough details; every one is optional and replaced as a whole.
-- Tags are trimmed and de-duplicated (first spelling wins), empty ones dropped.
create or replace function public.archive_set_details(
  p_id uuid, p_tags text[], p_rating numeric, p_deaths int, p_reloads int, p_notes text)
returns public.archive_games
language plpgsql
security definer
set search_path = public
as $$
declare
  clean text[];
  n text := nullif(btrim(coalesce(p_notes, '')), '');
  g public.archive_games;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  select coalesce(array_agg(tag order by pos), '{}') into clean
    from (select btrim(x) as tag, min(ord) as pos
            from unnest(coalesce(p_tags, '{}')) with ordinality as u (x, ord)
           where btrim(x) <> ''
           group by btrim(x)) s;
  if cardinality(clean) > 20 or exists (select 1 from unnest(clean) as t (tag) where length(tag) > 40)
     or (p_rating is not null and (p_rating < 1 or p_rating > 10 or p_rating * 2 <> trunc(p_rating * 2)))
     or p_deaths < 0 or p_reloads < 0
     or length(n) > 5000 then
    raise exception 'archive_bad_value';
  end if;
  update public.archive_games
     set tags = clean, rating = p_rating, deaths = p_deaths, reloads = p_reloads, notes = n,
         updated_at = now()
   where id = p_id
  returning * into g;
  if not found then
    raise exception 'archive_game_not_found';
  end if;
  return g;
end;
$$;

-- Recordings: appended at the end; only http(s) URLs; the label is optional.
create or replace function public.archive_add_link(p_id uuid, p_url text, p_label text)
returns public.archive_games
language plpgsql
security definer
set search_path = public
as $$
declare
  u text := btrim(coalesce(p_url, ''));
  l text := nullif(btrim(coalesce(p_label, '')), '');
  g public.archive_games;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  if u !~* '^https?://[^[:space:]]+$' or length(u) > 2000 then
    raise exception 'archive_bad_url';
  end if;
  if length(l) > 100 then
    raise exception 'archive_bad_value';
  end if;
  update public.archive_games
     set links = links || jsonb_build_array(
                   case when l is null then jsonb_build_object('url', u)
                        else jsonb_build_object('url', u, 'label', l) end),
         updated_at = now()
   where id = p_id
  returning * into g;
  if not found then
    raise exception 'archive_game_not_found';
  end if;
  return g;
end;
$$;

-- Removes the recording at p_index (0-based, the order the site shows them in).
create or replace function public.archive_remove_link(p_id uuid, p_index int)
returns public.archive_games
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.archive_games;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  select * into g from public.archive_games where id = p_id for update;
  if not found then
    raise exception 'archive_game_not_found';
  end if;
  if p_index is null or p_index < 0 or p_index >= jsonb_array_length(g.links) then
    raise exception 'archive_bad_value';
  end if;
  update public.archive_games
     set links = links - p_index, updated_at = now()
   where id = p_id
  returning * into g;
  return g;
end;
$$;

-- Replaces the recording at p_index (0-based) with a new URL and label, keeping its place in the list.
create or replace function public.archive_set_link(p_id uuid, p_index int, p_url text, p_label text)
returns public.archive_games
language plpgsql
security definer
set search_path = public
as $$
declare
  u text := btrim(coalesce(p_url, ''));
  l text := nullif(btrim(coalesce(p_label, '')), '');
  g public.archive_games;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  select * into g from public.archive_games where id = p_id for update;
  if not found then
    raise exception 'archive_game_not_found';
  end if;
  if p_index is null or p_index < 0 or p_index >= jsonb_array_length(g.links) then
    raise exception 'archive_bad_value';
  end if;
  if u !~* '^https?://[^[:space:]]+$' or length(u) > 2000 then
    raise exception 'archive_bad_url';
  end if;
  if length(l) > 100 then
    raise exception 'archive_bad_value';
  end if;
  update public.archive_games
     set links = jsonb_set(links, array[p_index::text],
                   case when l is null then jsonb_build_object('url', u)
                        else jsonb_build_object('url', u, 'label', l) end),
         updated_at = now()
   where id = p_id
  returning * into g;
  return g;
end;
$$;

-- Deletes a game from the archive (a game added by mistake). Cannot be undone.
create or replace function public.archive_delete_game(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
  delete from public.archive_games where id = p_id;
  if not found then
    raise exception 'archive_game_not_found';
  end if;
end;
$$;

revoke all on function public.archive_add_game(text, bigint, text)                    from public, anon, authenticated;
revoke all on function public.archive_set_status(uuid, text)                          from public, anon, authenticated;
revoke all on function public.archive_set_period(uuid, int, int, int, int)             from public, anon, authenticated;
revoke all on function public.archive_set_details(uuid, text[], numeric, int, int, text) from public, anon, authenticated;
revoke all on function public.archive_add_link(uuid, text, text)                      from public, anon, authenticated;
revoke all on function public.archive_remove_link(uuid, int)                          from public, anon, authenticated;
revoke all on function public.archive_set_link(uuid, int, text, text)                  from public, anon, authenticated;
revoke all on function public.archive_delete_game(uuid)                                from public, anon, authenticated;
grant execute on function public.archive_add_game(text, bigint, text)                    to authenticated;
grant execute on function public.archive_set_status(uuid, text)                          to authenticated;
grant execute on function public.archive_set_period(uuid, int, int, int, int)             to authenticated;
grant execute on function public.archive_set_details(uuid, text[], numeric, int, int, text) to authenticated;
grant execute on function public.archive_add_link(uuid, text, text)                      to authenticated;
grant execute on function public.archive_remove_link(uuid, int)                          to authenticated;
grant execute on function public.archive_set_link(uuid, int, text, text)                  to authenticated;
grant execute on function public.archive_delete_game(uuid)                                to authenticated;
