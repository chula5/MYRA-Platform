-- 0135 · INSTAGRAM STUDIO — what a theme is built on.
--
-- Chloe, 2026-12-21: "we can do other posts like niche brands as well, and icons: if it's
-- Kate Moss styled, pull a picture of a Kate Moss outfit and style it… style it three ways, a
-- cool item in the inventory that's relatively new."
--
-- Those themes are more than a brief (lib/instagram-studio/theme-types ThemeMeta):
--   {"format":"brand","brands":["Paloma Wool","Gimaguas"]}        YOU NEED TO KNOW
--   {"format":"icon","icon":"Kate Moss","look":"leopard coat…"}   GET THE LOOK
--   {"format":"piece","item":{item_id, name, brand, …}}           3 WAYS TO STYLE one new piece
-- Null for a plain theme. Nothing else changes.

alter table public.instagram_theme add column if not exists meta jsonb;
