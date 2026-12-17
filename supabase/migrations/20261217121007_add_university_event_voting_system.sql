alter table public.characters
  add column if not exists gender text
  check (gender is null or gender in ('Masculin', 'Féminin'));

alter table public.university_events
  add column if not exists voting_open boolean not null default false;

drop policy if exists "Members can view event votes" on public.university_event_votes;
drop policy if exists "Members can vote once per category" on public.university_event_votes;
drop policy if exists "Only voters and admins can view their event votes" on public.university_event_votes;
drop policy if exists "Admins can delete event votes" on public.university_event_votes;

alter table public.university_event_votes
  drop constraint if exists university_event_votes_event_id_voter_player_id_category_key;
alter table public.university_event_votes
  drop constraint if exists university_event_votes_category_check;
alter table public.university_event_votes
  drop column if exists voter_player_id;
alter table public.university_event_votes
  add column if not exists voter_character_id uuid references public.characters(id) on delete cascade;
alter table public.university_event_votes
  alter column voter_character_id set not null;
alter table public.university_event_votes
  add constraint university_event_votes_category_check
  check (category in ('king', 'queen', 'staff'));
alter table public.university_event_votes
  add constraint university_event_votes_event_voter_category_key
  unique (event_id, voter_character_id, category);

create index if not exists university_event_votes_event_category_idx
  on public.university_event_votes(event_id, category);
create index if not exists university_event_votes_candidate_idx
  on public.university_event_votes(candidate_character_id);

create table if not exists public.university_event_vote_exclusions (
  event_id uuid not null references public.university_events(id) on delete cascade,
  category text not null check (category in ('king', 'queen', 'staff')),
  character_id uuid not null references public.characters(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, category, character_id)
);
alter table public.university_event_vote_exclusions enable row level security;
grant select, insert, delete on public.university_event_vote_exclusions to authenticated;

create policy "Approved members can view event vote exclusions"
on public.university_event_vote_exclusions for select to authenticated
using (
  public.is_admin()
  or exists (
    select 1 from public.players p
    where p.id = (select auth.uid()) and p.registration_status = 'approved'
  )
);
create policy "Admins can manage event vote exclusions"
on public.university_event_vote_exclusions for insert to authenticated
with check (public.is_admin());
create policy "Admins can restore event vote candidates"
on public.university_event_vote_exclusions for delete to authenticated
using (public.is_admin());

create policy "Only voters and admins can view their event votes"
on public.university_event_votes for select to authenticated
using (
  public.is_admin()
  or exists (
    select 1 from public.characters c
    where c.id = voter_character_id and c.player_id = (select auth.uid())
  )
);

create policy "Characters can vote once per category"
on public.university_event_votes for insert to authenticated
with check (
  exists (
    select 1 from public.players p
    where p.id = (select auth.uid()) and p.registration_status = 'approved'
  )
  and exists (
    select 1 from public.characters voter
    where voter.id = voter_character_id and voter.player_id = (select auth.uid())
  )
  and candidate_character_id <> voter_character_id
  and exists (
    select 1 from public.university_events e
    where e.id = event_id
      and e.status in ('scheduled', 'active')
      and e.voting_open = true
      and e.ends_at is not null
      and now() < e.ends_at - interval '24 hours'
  )
  and case category
    when 'king' then exists (
      select 1 from public.characters candidate
      where candidate.id = candidate_character_id
        and candidate.character_type = 'Étudiant(e)'
        and candidate.gender = 'Masculin'
    )
    when 'queen' then exists (
      select 1 from public.characters candidate
      where candidate.id = candidate_character_id
        and candidate.character_type = 'Étudiant(e)'
        and candidate.gender = 'Féminin'
    )
    when 'staff' then exists (
      select 1 from public.characters candidate
      where candidate.id = candidate_character_id
        and candidate.character_type = 'Membre du personnel'
    )
    else false
  end
  and not exists (
    select 1 from public.university_event_vote_exclusions x
    where x.event_id = event_id
      and x.category = category
      and x.character_id = candidate_character_id
  )
);

create policy "Admins can delete event votes"
on public.university_event_votes for delete to authenticated
using (public.is_admin());

grant select, insert, delete on public.university_event_votes to authenticated;

create or replace function public.admin_set_character_gender(
  p_character_id uuid,
  p_gender text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Accès réservé à l’administration.';
  end if;
  if p_gender not in ('Masculin', 'Féminin') then
    raise exception 'Genre invalide.';
  end if;
  update public.characters set gender = p_gender where id = p_character_id;
  if not found then
    raise exception 'Personnage introuvable.';
  end if;
end;
$$;
revoke all on function public.admin_set_character_gender(uuid, text) from public, anon;
grant execute on function public.admin_set_character_gender(uuid, text) to authenticated;

create or replace function public.get_university_event_vote_results(p_event_id uuid)
returns table(category text, candidate_character_id uuid, vote_count bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ends_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Connexion requise.';
  end if;
  if not public.is_admin() and not exists (
    select 1 from public.players p
    where p.id = auth.uid() and p.registration_status = 'approved'
  ) then
    raise exception 'Accès réservé aux membres validés.';
  end if;

  select e.ends_at into v_ends_at
  from public.university_events e
  where e.id = p_event_id;

  if not found then
    raise exception 'Événement introuvable.';
  end if;
  if not public.is_admin() and (v_ends_at is null or now() < v_ends_at - interval '24 hours') then
    raise exception 'Les résultats ne sont pas encore disponibles.';
  end if;

  return query
    select v.category, v.candidate_character_id, count(*)::bigint
    from public.university_event_votes v
    where v.event_id = p_event_id
    group by v.category, v.candidate_character_id;
end;
$$;
revoke all on function public.get_university_event_vote_results(uuid) from public, anon;
grant execute on function public.get_university_event_vote_results(uuid) to authenticated;