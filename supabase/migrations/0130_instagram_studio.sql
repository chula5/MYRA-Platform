-- 0130 · INSTAGRAM STUDIO — a template + an outfit photo → a post for @myraassistant.
--
-- Chloe, 2026-12-17: "click a template that I set up … an outfit photo, and it will know the
-- items … recreate the image, and then it goes on to Instagram, and it also can create a
-- caption that I would create."
--
-- /admin/instagram (lib/instagram-studio). A TEMPLATE is a picture of a post she likes, with
-- her notes on what to keep from it. A POST is one outfit photo from an Outfit Review project
-- (the pieces are copied on to the row, so a deleted look never empties a post) recreated in
-- one or more templates — several pictures make a carousel — with a caption she can edit.
-- Nothing reaches Instagram until she presses POST. The ACCOUNT is the one Instagram sign-in
-- the house posts through; its token is stored encrypted like a member's (0061).
--
-- Admin only, service-role only: RLS on, no policies.

create table if not exists public.instagram_template (
  template_id  uuid primary key default gen_random_uuid(),
  name         text not null,
  image_url    text not null,
  -- What to keep from it, in her words; read by the picture and the caption.
  notes        text,
  -- A grid, flat lay or collage that shows the pieces on their own: the picture model is
  -- also shown each piece's own product photo.
  use_pieces   boolean not null default false,
  created_at   timestamptz not null default now()
);
alter table public.instagram_template enable row level security;

create table if not exists public.instagram_post (
  post_id        uuid primary key default gen_random_uuid(),
  -- Where the outfit came from. No foreign keys: the post keeps its own copy of the pieces.
  look_id        uuid,
  project_id     uuid,
  project_title  text,
  photo_url      text not null,
  pieces         jsonb not null default '[]'::jsonb,
  -- The pictures, in carousel order: [{ url, template_id, template_name, text }]
  images         jsonb not null default '[]'::jsonb,
  caption        text not null default '',
  status         text not null default 'generating' check (status in ('generating','ready','failed','posting','posted')),
  error          text,
  ig_media_id    text,
  ig_permalink   text,
  posted_at      timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
alter table public.instagram_post enable row level security;
create index if not exists instagram_post_created_idx on public.instagram_post (created_at desc);

create table if not exists public.instagram_account (
  ig_user_id        text primary key,
  username          text,
  token_enc         text not null,
  token_expires_at  timestamptz,
  connected_at      timestamptz not null default now()
);
alter table public.instagram_account enable row level security;
