drop policy if exists "Characters can vote once per category" on public.university_event_votes;
create policy "Characters can vote once per category"
on public.university_event_votes for insert to authenticated
with check (
  exists (
    select 1 from public.players p
    where p.id = (select auth.uid()) and p.registration_status = 'approved'
  )
  and exists (
    select 1 from public.characters voter
    where voter.id = university_event_votes.voter_character_id
      and voter.player_id = (select auth.uid())
  )
  and university_event_votes.candidate_character_id <> university_event_votes.voter_character_id
  and exists (
    select 1 from public.university_events e
    where e.id = university_event_votes.event_id
      and e.status in ('scheduled', 'active')
      and e.voting_open = true
      and e.ends_at is not null
      and now() < e.ends_at - interval '24 hours'
  )
  and case university_event_votes.category
    when 'king' then exists (
      select 1 from public.characters candidate
      where candidate.id = university_event_votes.candidate_character_id
        and candidate.character_type = 'Étudiant(e)'
        and candidate.gender = 'Masculin'
    )
    when 'queen' then exists (
      select 1 from public.characters candidate
      where candidate.id = university_event_votes.candidate_character_id
        and candidate.character_type = 'Étudiant(e)'
        and candidate.gender = 'Féminin'
    )
    when 'staff' then exists (
      select 1 from public.characters candidate
      where candidate.id = university_event_votes.candidate_character_id
        and candidate.character_type = 'Membre du personnel'
    )
    else false
  end
  and not exists (
    select 1 from public.university_event_vote_exclusions x
    where x.event_id = university_event_votes.event_id
      and x.category = university_event_votes.category
      and x.character_id = university_event_votes.candidate_character_id
  )
);