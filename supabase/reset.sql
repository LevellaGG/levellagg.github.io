-- DEV ONLY, DESTRUCTIVE: wipes ALL rounds, votes and rejections (including real ones). NEVER run in the production project.
-- Keep the reset block in sync with reset.sql / seed.sql.

-- Dev reset: removes all rounds/votes/rejections, the fake seed users, their
-- seed credits and the fake seed games. Leaves real users, admins and cached IGDB games alone.
-- Run as owner in the Supabase SQL Editor.

delete from public.round_rejections;
delete from public.votes;
delete from public.rounds;
delete from public.point_credits where redemption_id like 'seed-%';

-- Cascades to auth.identities, public.profiles, public.admins and votes.
delete from auth.users where email like '%@example.test';

delete from public.games where igdb_id >= 9000000;
