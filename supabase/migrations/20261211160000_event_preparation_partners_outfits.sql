create table if not exists public.event_partner_invitations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.university_events(id) on delete cascade,
  inviter_character_id uuid not null references public.characters(id) on delete cascade,
  invitee_character_id uuid not null references public.characters(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint event_partner_invitation_distinct_characters check (inviter_character_id <> invitee_character_id),
  constraint event_partner_invitation_unique unique (event_id, inviter_character_id, invitee_character_id)
);
create index if not exists event_partner_invitation_event_idx on public.event_partner_invitations(event_id);
create index if not exists event_partner_invitation_invitee_idx on public.event_partner_invitations(invitee_character_id,status);
alter table public.event_partner_invitations enable row level security;
create policy "Characters can view their event partner invitations" on public.event_partner_invitations
for select to authenticated using (
 exists (select 1 from public.characters c where c.id=inviter_character_id and c.player_id=auth.uid())
 or exists (select 1 from public.characters c where c.id=invitee_character_id and c.player_id=auth.uid())
);
revoke all on public.event_partner_invitations from anon,authenticated;
grant select on public.event_partner_invitations to authenticated;

create or replace function public.invite_event_partner(p_event_id uuid,p_inviter_character_id uuid,p_invitee_character_id uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_inviter_type text; v_invitee_type text; v_start timestamptz;
begin
 if auth.uid() is null then raise exception 'Connexion requise.'; end if;
 select character_type into v_inviter_type from public.characters where id=p_inviter_character_id and player_id=auth.uid();
 if not found then raise exception 'Personnage expéditeur introuvable.'; end if;
 select character_type into v_invitee_type from public.characters where id=p_invitee_character_id;
 if not found then raise exception 'Personnage destinataire introuvable.'; end if;
 if v_inviter_type is distinct from v_invitee_type then raise exception 'Un étudiant ne peut inviter qu’un étudiant, et un professionnel uniquement un professionnel.'; end if;
 select starts_at into v_start from public.university_events where id=p_event_id and status in ('scheduled','active');
 if not found or v_start<=now() then raise exception 'La période de choix du partenaire est terminée.'; end if;
 if p_inviter_character_id::text < p_invitee_character_id::text then
   perform pg_advisory_xact_lock(hashtextextended(p_event_id::text||':'||p_inviter_character_id::text,0));
   perform pg_advisory_xact_lock(hashtextextended(p_event_id::text||':'||p_invitee_character_id::text,0));
 else
   perform pg_advisory_xact_lock(hashtextextended(p_event_id::text||':'||p_invitee_character_id::text,0));
   perform pg_advisory_xact_lock(hashtextextended(p_event_id::text||':'||p_inviter_character_id::text,0));
 end if;
 if exists(select 1 from public.event_partner_invitations i where i.event_id=p_event_id and i.status in ('accepted','pending')
   and (i.inviter_character_id in (p_inviter_character_id,p_invitee_character_id) or i.invitee_character_id in (p_inviter_character_id,p_invitee_character_id))) then
   raise exception 'Un des personnages a déjà un partenaire confirmé ou une invitation en attente.';
 end if;
 insert into public.event_partner_invitations(event_id,inviter_character_id,invitee_character_id)
 values(p_event_id,p_inviter_character_id,p_invitee_character_id) returning id into v_id;
 return v_id;
end; $$;
revoke all on function public.invite_event_partner(uuid,uuid,uuid) from public,anon;
grant execute on function public.invite_event_partner(uuid,uuid,uuid) to authenticated;

create or replace function public.respond_event_partner_invitation(p_invitation_id uuid,p_accept boolean)
returns void language plpgsql security definer set search_path=public as $$
declare v_inv public.event_partner_invitations%rowtype; v_a text; v_b text; v_start timestamptz;
begin
 if auth.uid() is null then raise exception 'Connexion requise.'; end if;
 select * into v_inv from public.event_partner_invitations where id=p_invitation_id for update;
 if not found or v_inv.status<>'pending' then raise exception 'Cette invitation n’est plus disponible.'; end if;
 if not exists(select 1 from public.characters c where c.id=v_inv.invitee_character_id and c.player_id=auth.uid()) then
   raise exception 'Seul le personnage invité peut répondre.';
 end if;
 select starts_at into v_start from public.university_events where id=v_inv.event_id and status in ('scheduled','active');
 if not found or v_start<=now() then raise exception 'La période de choix du partenaire est terminée.'; end if;
 if v_inv.inviter_character_id::text < v_inv.invitee_character_id::text then
   perform pg_advisory_xact_lock(hashtextextended(v_inv.event_id::text||':'||v_inv.inviter_character_id::text,0));
   perform pg_advisory_xact_lock(hashtextextended(v_inv.event_id::text||':'||v_inv.invitee_character_id::text,0));
 else
   perform pg_advisory_xact_lock(hashtextextended(v_inv.event_id::text||':'||v_inv.invitee_character_id::text,0));
   perform pg_advisory_xact_lock(hashtextextended(v_inv.event_id::text||':'||v_inv.inviter_character_id::text,0));
 end if;
 if p_accept then
   select character_type into v_a from public.characters where id=v_inv.inviter_character_id;
   select character_type into v_b from public.characters where id=v_inv.invitee_character_id;
   if v_a is distinct from v_b then raise exception 'Les catégories de personnages ne correspondent pas.'; end if;
   if exists(select 1 from public.event_partner_invitations i where i.event_id=v_inv.event_id and i.status='accepted'
     and (i.inviter_character_id in (v_inv.inviter_character_id,v_inv.invitee_character_id) or i.invitee_character_id in (v_inv.inviter_character_id,v_inv.invitee_character_id))) then
     raise exception 'Un des personnages a déjà un partenaire confirmé.';
   end if;
   update public.event_partner_invitations set status='accepted',responded_at=now() where id=p_invitation_id;
   update public.event_partner_invitations set status='cancelled',responded_at=now()
    where event_id=v_inv.event_id and id<>p_invitation_id and status='pending'
    and (inviter_character_id in (v_inv.inviter_character_id,v_inv.invitee_character_id) or invitee_character_id in (v_inv.inviter_character_id,v_inv.invitee_character_id));
 else
   update public.event_partner_invitations set status='declined',responded_at=now() where id=p_invitation_id;
 end if;
end; $$;
revoke all on function public.respond_event_partner_invitation(uuid,boolean) from public,anon;
grant execute on function public.respond_event_partner_invitation(uuid,boolean) to authenticated;

create table if not exists public.event_outfits (
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references public.university_events(id) on delete cascade,
 character_id uuid not null references public.characters(id) on delete cascade,
 image_url text not null,
 caption text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(event_id,character_id)
);
alter table public.event_outfits enable row level security;
create policy "Approved members can view event outfits" on public.event_outfits
for select to authenticated using (
 exists(select 1 from public.players p where p.id=auth.uid() and p.registration_status='approved') or public.is_admin()
);
create policy "Characters can submit outfits during events" on public.event_outfits
for insert to authenticated with check (
 exists(select 1 from public.characters c where c.id=character_id and c.player_id=auth.uid())
 and exists(select 1 from public.university_events e where e.id=event_id and e.starts_at<=now() and (e.ends_at is null or e.ends_at>=now()) and e.status in ('scheduled','active'))
);
create policy "Characters can update their outfits during events" on public.event_outfits
for update to authenticated using (
 exists(select 1 from public.characters c where c.id=character_id and c.player_id=auth.uid())
) with check (
 exists(select 1 from public.characters c where c.id=character_id and c.player_id=auth.uid())
 and exists(select 1 from public.university_events e where e.id=event_id and e.starts_at<=now() and (e.ends_at is null or e.ends_at>=now()) and e.status in ('scheduled','active'))
);
grant select,insert,update on public.event_outfits to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('university-event-outfits','university-event-outfits',true,10485760,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=true,file_size_limit=10485760,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists "Approved members can view event outfit images" on storage.objects;
create policy "Approved members can view event outfit images" on storage.objects
for select to authenticated using (bucket_id='university-event-outfits' and (
 exists(select 1 from public.players p where p.id=auth.uid() and p.registration_status='approved') or public.is_admin()
));
drop policy if exists "Characters can upload event outfit images during event" on storage.objects;
create policy "Characters can upload event outfit images during event" on storage.objects
for insert to authenticated with check (
 bucket_id='university-event-outfits' and exists(
  select 1 from public.characters c join public.university_events e on e.id=(storage.foldername(name))[1]::uuid
  where c.id=(storage.foldername(name))[2]::uuid and c.player_id=auth.uid()
   and e.starts_at<=now() and (e.ends_at is null or e.ends_at>=now()) and e.status in ('scheduled','active')
 )
);
drop policy if exists "Characters can delete their event outfit images" on storage.objects;
create policy "Characters can delete their event outfit images" on storage.objects
for delete to authenticated using (
 bucket_id='university-event-outfits' and exists(
  select 1 from public.characters c where c.id=(storage.foldername(name))[2]::uuid and c.player_id=auth.uid()
 )
);
