-- 0136 · INSTAGRAM STUDIO — when a post goes up.
--
-- Chloe, 2026-12-24: "create the posts and then I can like bulk schedule them throughout days".
--
-- The time she gave it; null for a draft with no time. Every quarter of an hour the cron
-- (/api/cron/instagram-schedule) posts the ready ones whose time has come and clears this as it
-- takes each, so a post is never sent twice. Nothing is given a time but by her.

alter table public.instagram_post add column if not exists scheduled_for timestamptz;
create index if not exists instagram_post_scheduled_idx on public.instagram_post (scheduled_for) where scheduled_for is not null;
