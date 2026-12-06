-- DEV ONLY, DESTRUCTIVE: wipes ALL rounds, votes and rejections (including real ones). NEVER run in the production project.
-- Keep the reset block in sync with reset.sql / seed.sql.

-- Dev seed: 8 fake Twitch viewers, one finished round and one open round with
-- uneven votes. Games: real IGDB games already cached by searches (with covers)
-- are used first; fake cover-less games fill any remaining slots.
-- Tip: search a few games on the site first, then run this to get real covers.
-- Re-runnable (resets first). Run as owner in the Supabase SQL Editor (RLS does not apply).

-- ---- reset (same as reset.sql) ----
delete from public.round_rejections;
delete from public.votes;
delete from public.rounds;
delete from auth.users where email like '%@example.test';
delete from public.games where igdb_id >= 9000000;

-- ---- fake users; the identity insert fills public.profiles via trigger ----
insert into auth.users (id, aud, role, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid,
       'authenticated', 'authenticated',
       'viewer' || n || '@example.test',
       jsonb_build_object('nickname', 'FakeViewer' || n, 'avatar_url', null)
  from generate_series(1, 8) n;

insert into auth.identities (user_id, provider, provider_id, identity_data)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid,
       'twitch', 'fake-' || n,
       jsonb_build_object('nickname', 'FakeViewer' || n, 'avatar_url', null)
  from generate_series(1, 8) n;

-- ---- fallback fake games (cover_url null: the UI shows its neon placeholder) ----
insert into public.games (igdb_id, name, cover_url, release_year, platforms) values
  (9000001, 'Hollow Knight',          null, 2017, array['PC','Nintendo Switch']),
  (9000002, 'Celeste',                null, 2018, array['PC','Nintendo Switch']),
  (9000003, 'Hades',                  null, 2020, array['PC','Nintendo Switch']),
  (9000004, 'Stardew Valley',         null, 2016, array['PC','Nintendo Switch']),
  (9000005, 'Dead Cells',             null, 2018, array['PC','Nintendo Switch']),
  (9000006, 'Cuphead',                null, 2017, array['PC','Xbox One']),
  (9000007, 'Disco Elysium',          null, 2019, array['PC']),
  (9000008, 'Outer Wilds',            null, 2019, array['PC','Xbox One']);

-- ---- slots 1..8: newest cached real games with covers, then fake ones ----
-- (computed inline in each statement -- no helper table needed)

-- ---- finished round (winner = slot 1) ----
with slots as (
  select row_number() over (order by pri, fetched_at desc nulls last, igdb_id) as slot, igdb_id
    from (select igdb_id, 0 as pri, fetched_at from public.games
           where igdb_id < 9000000 and cover_url is not null
          union all
          select igdb_id, 1, null from public.games where igdb_id >= 9000000) picks
),
r as (
  insert into public.rounds (title, status, opened_at, closed_at, winner_igdb_id, spun_at)
  values ('Тестовый раунд (прошлый)', 'done',
          now() - interval '7 days', now() - interval '6 days',
          (select igdb_id from slots where slot = 1), now() - interval '6 days')
  returning id
)
insert into public.votes (round_id, user_id, igdb_id)
select r.id, ('00000000-0000-0000-0000-00000000000' || v.u)::uuid, s.igdb_id
  from r, (values (1, 1), (2, 1), (3, 2)) as v(u, slot)
  join slots s on s.slot = v.slot;

-- ---- open round: counts 3/2/1/1/1 over slots 1..5 ----
with slots as (
  select row_number() over (order by pri, fetched_at desc nulls last, igdb_id) as slot, igdb_id
    from (select igdb_id, 0 as pri, fetched_at from public.games
           where igdb_id < 9000000 and cover_url is not null
          union all
          select igdb_id, 1, null from public.games where igdb_id >= 9000000) picks
),
r as (
  insert into public.rounds (title, status) values ('Тестовый раунд', 'open')
  returning id
)
insert into public.votes (round_id, user_id, igdb_id)
select r.id, ('00000000-0000-0000-0000-00000000000' || v.u)::uuid, s.igdb_id
  from r, (values
    (1, 1), (2, 1), (3, 1),
    (4, 2), (5, 2),
    (6, 3), (7, 4), (8, 5)
  ) as v(u, slot)
  join slots s on s.slot = v.slot;
