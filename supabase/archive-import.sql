-- One-off: copies the games that lived in public/data.json into archive_games.
-- Run once per project (dev and prod) after supabase/schema.sql, in the SQL Editor.
-- Safe to re-run: existing ids are skipped, so games edited or added from the site stay as they are.

insert into public.archive_games
  (id, title, alt_titles, year, month, status, tags, links, cover, created_at, updated_at)
values
  ('300ca6c9-0368-4f1c-909b-7298de5450d8', 'Atomic Heart', 'Атомик Харт', 2026, 11, 'completed',
   '{}', '[]', '/uploads/atomic-heart.jpg', '2026-12-04T21:47:23.139Z', '2026-12-04T21:47:23.139Z'),
  ('dabf6a84-3864-4889-b676-e4b494779253', 'The Last of Us Part I', 'The Last of Us 1, Одни из нас, TLOU', 2026, 12,
   'in_progress', '{}', '[]', '/uploads/the-last-of-us-part-1.jpg', '2026-12-04T21:47:23.139Z',
   '2026-12-04T21:47:23.139Z')
on conflict (id) do nothing;
