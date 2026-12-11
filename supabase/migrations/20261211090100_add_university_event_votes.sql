create table if not exists public.university_event_votes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.university_events(id) on delete cascade,
  voter_player_id uuid not null references public.players(id) on delete cascade,
  category text not null check (category in ('plus_beau','plus_belle')),
  candidate_character_id uuid not null references public.characters(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (event_id, voter_player_id, category)
);
alter table public.university_event_votes enable row level security;
grant select, insert on public.university_event_votes to authenticated;
create policy "Members can view event votes" on public.university_event_votes for select to authenticated using (public.is_admin() or exists (select 1 from public.players p where p.id=auth.uid() and p.registration_status='approved'));
create policy "Members can vote once per category" on public.university_event_votes for insert to authenticated with check (
  voter_player_id=auth.uid()
  and exists (select 1 from public.players p where p.id=auth.uid() and p.registration_status='approved')
  and exists (select 1 from public.university_events e where e.id=event_id and e.status in ('scheduled','active') and coalesce((e.features->>'voting')::boolean,false))
  and exists (select 1 from public.characters c where c.id=candidate_character_id and c.character_type ilike '%étudiant%')
);