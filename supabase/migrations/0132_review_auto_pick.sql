-- OUTFIT REVIEW PROJECTS — MYRA checks each anchor's looks and picks one.
--
-- A project can now run its own first pass (lib/review-autopick): every look
-- is put through the styling checks (lib/review-checks) and MYRA's eye on the
-- photos, the one most likely to be a yes is made into a draft and shot on
-- Higgsfield, and an anchor where nothing passes is composed again. What was
-- checked is kept on the look, so the card can say why.
--
-- A look MYRA picked is not a decision of Chloe's: nothing is learned from it
-- until she keeps it (confirmed_at) or turns it down.

alter table review_project
  add column if not exists auto_pick boolean not null default false,
  add column if not exists pick_log jsonb not null default '{}'::jsonb;

alter table review_project_look
  add column if not exists checks jsonb,
  add column if not exists picked_by text,
  add column if not exists confirmed_at timestamptz,
  add column if not exists attempt smallint not null default 1;

comment on column review_project.auto_pick is 'MYRA checks each anchor''s looks, picks the best and shoots it';
comment on column review_project.pick_log is 'Per anchor (or anchor|way): {status: picked|none, attempts, look_id, note, at}';
comment on column review_project_look.checks is 'The styling checks run on this look: [{key, group, label, status: pass|fail|unknown, note}]';
comment on column review_project_look.picked_by is 'myra when the look was picked by the auto-pick; null when Chloe picked it';
comment on column review_project_look.confirmed_at is 'When Chloe kept a look MYRA picked (the moment it counts as her yes)';
comment on column review_project_look.attempt is 'Which composing pass this look came from (1 = first, 2+ = composed again after nothing passed)';
