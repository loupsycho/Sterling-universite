-- Open outfit deposits during event preparation and correct Storage path checks.
drop policy if exists "Characters can submit outfits during events" on public.event_outfits;
create policy "Characters can submit outfits during preparation"
on public.event_outfits
for insert to authenticated
with check (
  exists (
    select 1 from public.characters c
    where c.id = event_outfits.character_id
      and c.player_id = auth.uid()
  )
  and exists (
    select 1 from public.university_events e
    where e.id = event_outfits.event_id
      and (e.ends_at is null or e.ends_at >= now())
      and e.status in ('scheduled', 'active')
  )
);

drop policy if exists "Characters can update their outfits during events" on public.event_outfits;
create policy "Characters can update their outfits during preparation"
on public.event_outfits
for update to authenticated
using (
  exists (
    select 1 from public.characters c
    where c.id = event_outfits.character_id
      and c.player_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.characters c
    where c.id = event_outfits.character_id
      and c.player_id = auth.uid()
  )
  and exists (
    select 1 from public.university_events e
    where e.id = event_outfits.event_id
      and (e.ends_at is null or e.ends_at >= now())
      and e.status in ('scheduled', 'active')
  )
);

drop policy if exists "Characters can upload event outfit images during event" on storage.objects;
drop policy if exists "Characters can upload event outfit images during preparation" on storage.objects;
create policy "Characters can upload event outfit images during preparation"
on storage.objects
for insert to authenticated
with check (
  bucket_id = 'university-event-outfits'
  and exists (
    select 1
    from public.characters c
    join public.university_events e
      on e.id = ((storage.foldername(storage.objects.name))[1])::uuid
    where c.id = ((storage.foldername(storage.objects.name))[2])::uuid
      and c.player_id = auth.uid()
      and (e.ends_at is null or e.ends_at >= now())
      and e.status in ('scheduled', 'active')
  )
);

drop policy if exists "Characters can delete their event outfit images" on storage.objects;
create policy "Characters can delete their event outfit images"
on storage.objects
for delete to authenticated
using (
  bucket_id = 'university-event-outfits'
  and exists (
    select 1 from public.characters c
    where c.id = ((storage.foldername(storage.objects.name))[2])::uuid
      and c.player_id = auth.uid()
  )
);