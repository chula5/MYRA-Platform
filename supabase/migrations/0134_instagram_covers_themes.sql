-- 0134 · INSTAGRAM STUDIO — cover photographs and themes.
--
-- Chloe, 2026-12-21: "create cool cover images for each of the posts… 5 options with a photo
-- behind… I can click the cover photo that I want", and "I need you to be pulling post
-- suggestions in… from other magazines, Substacks… I can click on the theme and then create
-- outfits around that theme."
--
-- A COVER PHOTO is an outfit photo taken again in a cover room (lib/instagram-studio/
-- cover-shot): kept so the five covers can be drawn over it again, and so a second post from
-- the same project can use it. The cover itself lives on the post's first slide (images jsonb).
--
-- A THEME is an idea for a post: the words for its cover, the brief Outfit Review is given,
-- and where the idea came from (a magazine or newsletter's feed, the calendar, or her own).
-- MAKE OUTFITS turns it into an Outfit Review project; NOT FOR ME hides it for good. `key`
-- stops the same idea being suggested twice.
--
-- A THEME SOURCE is a feed she added, or one of the built-in ones switched off.
--
-- Admin only, service-role only: RLS on, no policies.

create table if not exists public.instagram_cover_photo (
  photo_id    uuid primary key default gen_random_uuid(),
  post_id     uuid,
  project_id  uuid,
  url         text not null,
  -- Which cover room (covers.ts COVER_SETS) and which outfit photo it was taken from.
  set_id      text,
  source_url  text,
  created_at  timestamptz not null default now()
);
alter table public.instagram_cover_photo enable row level security;
create index if not exists instagram_cover_photo_post_idx on public.instagram_cover_photo (post_id);
create index if not exists instagram_cover_photo_project_idx on public.instagram_cover_photo (project_id);

create table if not exists public.instagram_theme (
  theme_id     uuid primary key default gen_random_uuid(),
  key          text not null unique,
  -- The words for the cover and the small line above them.
  title        text not null,
  kicker       text,
  -- What Outfit Review is asked to compose, and whether as looks or one piece three ways.
  brief        text not null,
  kind         text not null default 'looks' check (kind in ('looks','three_ways')),
  -- One line on why now, in MYRA's words (never the source's).
  angle        text,
  source       text not null check (source in ('feed','calendar','own')),
  source_name  text,
  link         text,
  status       text not null default 'new' check (status in ('new','made','dismissed')),
  project_id   uuid,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table public.instagram_theme enable row level security;
create index if not exists instagram_theme_status_idx on public.instagram_theme (status, created_at desc);

create table if not exists public.instagram_theme_source (
  source_id   uuid primary key default gen_random_uuid(),
  name        text not null,
  feed_url    text not null unique,
  kind        text not null default 'magazine' check (kind in ('magazine','newsletter')),
  -- A built-in source she does not want read.
  off         boolean not null default false,
  created_at  timestamptz not null default now()
);
alter table public.instagram_theme_source enable row level security;
