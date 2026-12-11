-- Listing RP schema and secured RPC endpoints.
create table public.rp_sessions(id uuid primary key default gen_random_uuid(),created_by uuid not null,status text not null default 'active' check(status in('active','finished')),location text not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),finished_at timestamptz);
create index rp_sessions_status_created_at_idx on public.rp_sessions(status,created_at desc);
create table public.rp_participants(id uuid primary key default gen_random_uuid(),session_id uuid not null references public.rp_sessions(id) on delete cascade,character_id uuid references public.characters(id) on delete set null,character_name text not null,first_name text,player_id uuid,discord_username text,joined_at timestamptz not null default now(),left_at timestamptz);
create index rp_participants_session_idx on public.rp_participants(session_id,joined_at);
create index rp_participants_player_idx on public.rp_participants(player_id);
create unique index rp_participants_one_active_rp_per_character_idx on public.rp_participants(character_id) where character_id is not null and left_at is null;
create table public.rp_session_events(id uuid primary key default gen_random_uuid(),session_id uuid not null references public.rp_sessions(id) on delete cascade,action text not null check(action in('begin','change','finish')),actor_character_id uuid references public.characters(id) on delete set null,actor_player_id uuid,actor_character_name text not null,actor_first_name text,details jsonb not null default '{}'::jsonb,created_at timestamptz not null default now());
create index rp_session_events_session_created_idx on public.rp_session_events(session_id,created_at);
alter table public.rp_sessions enable row level security;
alter table public.rp_participants enable row level security;
alter table public.rp_session_events enable row level security;
revoke all on public.rp_sessions from anon,authenticated;
revoke all on public.rp_participants from anon,authenticated;
revoke all on public.rp_session_events from anon,authenticated;

create or replace function public.rp_archive_participants_after_finish() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status='active' and new.status='finished' then update public.rp_participants set left_at=coalesce(left_at,new.finished_at,now()) where session_id=new.id and left_at is null; end if;
 return new;
end;$$;
create trigger rp_sessions_archive_participants after update of status on public.rp_sessions for each row execute function public.rp_archive_participants_after_finish();

create or replace function public.get_character_rp_listing(p_character_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=(select auth.uid()); r jsonb;
begin
 if u is null then raise exception 'Connexion requise.'; end if;
 if not exists(select 1 from public.characters c where c.id=p_character_id and c.player_id=u) then raise exception 'Ce personnage ne vous appartient pas.'; end if;
 select jsonb_build_object(
 'available_characters',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'first_name',c.first_name,'avatar_url',c.avatar_url,'discord_username',p.discord_username) order by c.first_name,c.name) from public.characters c join public.players p on p.id=c.player_id where c.id<>p_character_id and p.registration_status='approved' and c.status='approved'),'[]'::jsonb),
 'sessions',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'status',s.status,'location',s.location,'created_at',s.created_at,'updated_at',s.updated_at,'finished_at',s.finished_at,
 'participants',coalesce((select jsonb_agg(jsonb_build_object('id',rp.id,'character_id',rp.character_id,'character_name',rp.character_name,'first_name',rp.first_name,'player_id',rp.player_id,'discord_username',rp.discord_username,'joined_at',rp.joined_at,'left_at',rp.left_at) order by rp.joined_at) from public.rp_participants rp where rp.session_id=s.id),'[]'::jsonb),
 'events',coalesce((select jsonb_agg(jsonb_build_object('id',ev.id,'action',ev.action,'actor_character_name',ev.actor_character_name,'actor_first_name',ev.actor_first_name,'details',ev.details,'created_at',ev.created_at) order by ev.created_at) from public.rp_session_events ev where ev.session_id=s.id),'[]'::jsonb))
 order by s.created_at desc) from public.rp_sessions s where exists(select 1 from public.rp_participants rp where rp.session_id=s.id and rp.character_id=p_character_id)),'[]'::jsonb)
 ) into r; return r;
end;$$;

create or replace function public.start_rp(p_character_id uuid,p_participant_character_ids uuid[],p_location text) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=(select auth.uid()); sid uuid; ids uuid[]:=coalesce(p_participant_character_ids,'{}'::uuid[]); loc text:=nullif(btrim(p_location),''); an text; af text; n integer; snap jsonb;
begin
 if u is null then raise exception 'Connexion requise.'; end if;
 if loc is null then raise exception 'Indique le lieu du RP.'; end if;
 if cardinality(ids)=0 then raise exception 'Sélectionne au moins un personnage avec qui RP.'; end if;
 select c.name,c.first_name into an,af from public.characters c join public.players p on p.id=c.player_id where c.id=p_character_id and c.player_id=u and p.registration_status='approved' and c.status='approved';
 if not found then raise exception 'Ce personnage n’est pas disponible.'; end if;
 if p_character_id=any(ids) then raise exception 'Ton personnage est ajouté automatiquement. Ne le sélectionne pas.'; end if;
 if exists(select 1 from unnest(ids) as x group by x having count(*)>1) then raise exception 'Un personnage ne peut être sélectionné qu’une fois.'; end if;
 select count(*) into n from public.characters c join public.players p on p.id=c.player_id where c.id=any(ids) and p.registration_status='approved' and c.status='approved';
 if n<>cardinality(ids) then raise exception 'Un des personnages sélectionnés n’est plus disponible.'; end if;
 if exists(select 1 from public.rp_participants rp where rp.character_id=any(array_append(ids,p_character_id)) and rp.left_at is null) then raise exception 'Un des personnages sélectionnés a déjà un RP en cours.'; end if;
 insert into public.rp_sessions(created_by,location) values(u,loc) returning id into sid;
 begin
  insert into public.rp_participants(session_id,character_id,character_name,first_name,player_id,discord_username) select sid,c.id,c.name,c.first_name,c.player_id,p.discord_username from public.characters c join public.players p on p.id=c.player_id where c.id=any(array_append(ids,p_character_id));
  select coalesce(jsonb_agg(jsonb_build_object('character_id',rp.character_id,'first_name',rp.first_name,'character_name',rp.character_name)),'[]'::jsonb) into snap from public.rp_participants rp where rp.session_id=sid;
  insert into public.rp_session_events(session_id,action,actor_character_id,actor_player_id,actor_character_name,actor_first_name,details) values(sid,'begin',p_character_id,u,an,af,jsonb_build_object('location',loc,'participants',snap));
 exception when unique_violation then raise exception 'Un des personnages sélectionnés a déjà un RP en cours.';
 end; return sid;
end;$$;

create or replace function public.change_rp(p_session_id uuid,p_character_id uuid,p_added_character_ids uuid[],p_removed_character_ids uuid[],p_location text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=(select auth.uid()); adds uuid[]:=coalesce(p_added_character_ids,'{}'::uuid[]); rems uuid[]:=coalesce(p_removed_character_ids,'{}'::uuid[]); loc text:=nullif(btrim(p_location),''); an text; af text; n integer; added jsonb; removed jsonb;
begin
 if u is null then raise exception 'Connexion requise.'; end if;
 if loc is null then raise exception 'Indique le lieu du RP.'; end if;
 select c.name,c.first_name into an,af from public.characters c where c.id=p_character_id and c.player_id=u;
 if not found then raise exception 'Ce personnage ne vous appartient pas.'; end if;
 if not exists(select 1 from public.rp_sessions s join public.rp_participants rp on rp.session_id=s.id where s.id=p_session_id and s.status='active' and rp.character_id=p_character_id and rp.left_at is null) then raise exception 'Ce RP n’est plus actif pour ce personnage.'; end if;
 if p_character_id=any(rems) then raise exception 'Pour quitter ton propre RP, termine-le plutôt que de retirer ton personnage.'; end if;
 if exists(select 1 from unnest(adds) as x group by x having count(*)>1) or exists(select 1 from unnest(rems) as x group by x having count(*)>1) then raise exception 'Un personnage ne peut être sélectionné qu’une fois.'; end if;
 if adds&&rems then raise exception 'Un personnage ne peut pas être ajouté et retiré dans le même changement.'; end if;
 select count(*) into n from public.rp_participants rp where rp.session_id=p_session_id and rp.character_id=any(rems) and rp.left_at is null;
 if n<>cardinality(rems) then raise exception 'Un des personnages à retirer ne participe plus à ce RP.'; end if;
 select count(*) into n from public.characters c join public.players p on p.id=c.player_id where c.id=any(adds) and p.registration_status='approved' and c.status='approved' and not exists(select 1 from public.rp_participants old where old.session_id=p_session_id and old.character_id=c.id and old.left_at is null);
 if n<>cardinality(adds) then raise exception 'Un des personnages à ajouter est indisponible ou participe déjà à ce RP.'; end if;
 if exists(select 1 from public.rp_participants rp where rp.character_id=any(adds) and rp.left_at is null) then raise exception 'Un des personnages à ajouter a déjà un RP en cours.'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('first_name',rp.first_name,'character_name',rp.character_name)),'[]'::jsonb) into removed from public.rp_participants rp where rp.session_id=p_session_id and rp.character_id=any(rems) and rp.left_at is null;
 select coalesce(jsonb_agg(jsonb_build_object('first_name',c.first_name,'character_name',c.name)),'[]'::jsonb) into added from public.characters c where c.id=any(adds);
 begin
  update public.rp_participants set left_at=now() where session_id=p_session_id and character_id=any(rems) and left_at is null;
  insert into public.rp_participants(session_id,character_id,character_name,first_name,player_id,discord_username) select p_session_id,c.id,c.name,c.first_name,c.player_id,p.discord_username from public.characters c join public.players p on p.id=c.player_id where c.id=any(adds);
  update public.rp_sessions set location=loc,updated_at=now() where id=p_session_id;
  insert into public.rp_session_events(session_id,action,actor_character_id,actor_player_id,actor_character_name,actor_first_name,details) values(p_session_id,'change',p_character_id,u,an,af,jsonb_build_object('location',loc,'added',added,'removed',removed));
 exception when unique_violation then raise exception 'Un des personnages à ajouter a déjà un RP en cours.';
 end; return jsonb_build_object('success',true);
end;$$;

create or replace function public.finish_rp(p_session_id uuid,p_character_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=(select auth.uid()); an text; af text; loc text; snap jsonb;
begin
 if u is null then raise exception 'Connexion requise.'; end if;
 select c.name,c.first_name into an,af from public.characters c where c.id=p_character_id and c.player_id=u;
 if not found then raise exception 'Ce personnage ne vous appartient pas.'; end if;
 select s.location into loc from public.rp_sessions s join public.rp_participants rp on rp.session_id=s.id where s.id=p_session_id and s.status='active' and rp.character_id=p_character_id and rp.left_at is null;
 if not found then raise exception 'Ce RP n’est plus actif pour ce personnage.'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('first_name',rp.first_name,'character_name',rp.character_name)),'[]'::jsonb) into snap from public.rp_participants rp where rp.session_id=p_session_id and rp.left_at is null;
 insert into public.rp_session_events(session_id,action,actor_character_id,actor_player_id,actor_character_name,actor_first_name,details) values(p_session_id,'finish',p_character_id,u,an,af,jsonb_build_object('location',loc,'participants',snap));
 update public.rp_sessions set status='finished',finished_at=now(),updated_at=now() where id=p_session_id;
 return jsonb_build_object('success',true);
end;$$;

create or replace function public.get_admin_rp_listing()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r jsonb;
begin
 if not public.is_admin() then raise exception 'Accès réservé à l’administration.'; end if;
 select jsonb_build_object(
  'players', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'discord_username', p.discord_username,
        'characters', coalesce((
          select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'first_name',c.first_name) order by c.first_name,c.name)
          from public.characters c where c.player_id=p.id
        ), '[]'::jsonb)
      ) order by p.discord_username
    )
    from public.players p
    where p.registration_status='approved'
      and exists(select 1 from public.characters c where c.player_id=p.id)
  ), '[]'::jsonb),
  'sessions', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id',s.id,'status',s.status,'location',s.location,'created_at',s.created_at,
        'updated_at',s.updated_at,'finished_at',s.finished_at,
        'participants',coalesce((
          select jsonb_agg(jsonb_build_object('id',rp.id,'character_id',rp.character_id,'character_name',rp.character_name,'first_name',rp.first_name,'player_id',rp.player_id,'discord_username',rp.discord_username,'joined_at',rp.joined_at,'left_at',rp.left_at) order by rp.joined_at)
          from public.rp_participants rp where rp.session_id=s.id
        ),'[]'::jsonb),
        'events',coalesce((
          select jsonb_agg(jsonb_build_object('id',ev.id,'action',ev.action,'actor_character_name',ev.actor_character_name,'actor_first_name',ev.actor_first_name,'details',ev.details,'created_at',ev.created_at) order by ev.created_at)
          from public.rp_session_events ev where ev.session_id=s.id
        ),'[]'::jsonb)
      ) order by s.created_at desc
    )
    from public.rp_sessions s
  ), '[]'::jsonb)
 ) into r;
 return r;
end;
$$;

revoke all on function public.rp_archive_participants_after_finish() from public,anon,authenticated;
revoke all on function public.get_character_rp_listing(uuid) from public,anon;
revoke all on function public.start_rp(uuid,uuid[],text) from public,anon;
revoke all on function public.change_rp(uuid,uuid,uuid[],uuid[],text) from public,anon;
revoke all on function public.finish_rp(uuid,uuid) from public,anon;
revoke all on function public.get_admin_rp_listing() from public,anon;
grant execute on function public.get_character_rp_listing(uuid) to authenticated;
grant execute on function public.start_rp(uuid,uuid[],text) to authenticated;
grant execute on function public.change_rp(uuid,uuid,uuid[],uuid[],text) to authenticated;
grant execute on function public.finish_rp(uuid,uuid) to authenticated;
grant execute on function public.get_admin_rp_listing() to authenticated;
