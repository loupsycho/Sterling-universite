-- Add a 30-day manual bump timestamp to link announcements.
alter table public.link_announcements
  add column if not exists last_bumped_at timestamptz;

create index if not exists link_announcements_last_bumped_at_idx
  on public.link_announcements (last_bumped_at desc nulls last);

comment on column public.link_announcements.last_bumped_at is
  'Dernière remontée manuelle de la demande; délai de 30 jours calculé depuis cette date.';
