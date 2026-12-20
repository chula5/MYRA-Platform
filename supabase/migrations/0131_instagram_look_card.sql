-- 0131 · INSTAGRAM STUDIO — the LOOK CARD finish.
--
-- Chloe, 2026-12-20, sending a lookbook card on a clip hanger as a template: "have like the
-- look numbers changing and use the actual MYRA logo instead of it saying MYRA, maybe have in
-- little writing the items brand."
--
-- A picture model never letters exactly, so a template can now have a FINISH: the model is
-- asked for the card with its paper left blank, and MYRA prints on it afterwards
-- (lib/instagram-studio/look-card): the look number, the real logo, the outfit's brands.
-- The template remembers the last number it gave out, so each new post is the next look;
-- deleting a draft never hands a number out twice.

alter table public.instagram_template add column if not exists finish text check (finish in ('look-card'));
alter table public.instagram_template add column if not exists last_number integer not null default 0;
