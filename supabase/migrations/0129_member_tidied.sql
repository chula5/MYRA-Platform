-- 0129 · TIDIED AWAY — a member removes an occasion or an inspiration from Looks.
--
-- Chloe, 2026-12-13: "the user should also be able to delete the inspirations
-- and the occasions to tidy it up". Nothing is destroyed: the row is dated, her
-- pages stop showing it, Undo clears the date, and what she said about those
-- looks keeps teaching her taste. Looks she saved stay in Saved outfits.

alter table public.pilot_delivery     add column if not exists hidden_at timestamptz;
alter table public.member_inspiration add column if not exists hidden_at timestamptz;
