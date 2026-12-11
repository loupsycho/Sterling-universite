-- Allow each character one active normal RP and one active event RP.
alter table public.rp_sessions
  add column if not exists rp_type text not null default 'normal';
alter table public.rp_sessions drop constraint if exists rp_sessions_rp_type_check;
alter table public.rp_sessions add constraint rp_sessions_rp_type_check check (rp_type in ('normal','event'));

alter table public.rp_participants
  add column if not exists rp_type text not null default 'normal';
update public.rp_participants rp set rp_type=s.rp_type
from public.rp_sessions s where s.id=rp.session_id and rp.rp_type is distinct from s.rp_type;
alter table public.rp_participants drop constraint if exists rp_participants_rp_type_check;
alter table public.rp_participants add constraint rp_participants_rp_type_check check (rp_type in ('normal','event'));

drop index if exists public.rp_participants_one_active_rp_per_character_idx;
create unique index if not exists rp_participants_one_active_rp_per_type_idx
on public.rp_participants(character_id,rp_type)
where character_id is not null and left_at is null;

do $$
declare def text; nl text := chr(10);
begin
  if to_regprocedure('public.start_rp(uuid,uuid[],text)') is not null then
    def := pg_get_functiondef('public.start_rp(uuid,uuid[],text)'::regprocedure);
    def := replace(def,
      'public.start_rp(p_character_id uuid, p_participant_character_ids uuid[], p_location text)',
      'public.start_rp(p_character_id uuid, p_participant_character_ids uuid[], p_location text, p_rp_type text)');
    def := replace(def,
      'v_location text := nullif(btrim(p_location), '''');',
      'v_location text := nullif(btrim(p_location), '''');' || nl || '  v_rp_type text := coalesce(nullif(btrim(p_rp_type), ''''), ''normal'');');
    def := replace(def,
      'if v_location is null then raise exception ''Indique le lieu du RP.''; end if;',
      'if v_location is null then raise exception ''Indique le lieu du RP.''; end if;' || nl || '  if v_rp_type not in (''normal'', ''event'') then raise exception ''Type de RP invalide.''; end if;');
    def := replace(def,
      'where rp.character_id = any(array_append(v_ids, p_character_id))' || nl || '      and rp.left_at is null',
      'where rp.character_id = any(array_append(v_ids, p_character_id))' || nl || '      and rp.rp_type = v_rp_type and rp.left_at is null');
    def := replace(def,
      'insert into public.rp_sessions(created_by, location)' || nl || '  values (v_user_id, v_location)',
      'insert into public.rp_sessions(created_by, location, rp_type)' || nl || '  values (v_user_id, v_location, v_rp_type)');
    def := replace(def,
      'session_id, character_id, character_name, first_name, player_id, discord_username',
      'session_id, character_id, character_name, first_name, player_id, discord_username, rp_type');
    def := replace(def,
      'select v_session_id, c.id, c.name, c.first_name, c.player_id, p.discord_username',
      'select v_session_id, c.id, c.name, c.first_name, c.player_id, p.discord_username, v_rp_type');
    if position('v_rp_type text' in def)=0 then raise exception 'Could not prepare typed start_rp.'; end if;
    execute def;
    execute 'drop function public.start_rp(uuid,uuid[],text)';
    execute 'revoke all on function public.start_rp(uuid,uuid[],text,text) from public, anon';
    execute 'grant execute on function public.start_rp(uuid,uuid[],text,text) to authenticated';
  end if;

  def := pg_get_functiondef('public.change_rp(uuid,uuid,uuid[],uuid[],text)'::regprocedure);
  if position('rp_type' in def)=0 then
    def := replace(def,
      'if exists (select 1 from public.rp_participants rp' || nl || '    where rp.character_id = any(v_added) and rp.left_at is null) then',
      'if exists (select 1 from public.rp_participants rp' || nl ||
      '    join public.rp_sessions s on s.id = rp.session_id' || nl ||
      '    where rp.character_id = any(v_added) and rp.rp_type = s.rp_type' || nl ||
      '      and s.rp_type = (select current_session.rp_type from public.rp_sessions current_session where current_session.id = p_session_id)' || nl ||
      '      and rp.left_at is null) then');
    def := replace(def,
      'session_id, character_id, character_name, first_name, player_id, discord_username',
      'session_id, character_id, character_name, first_name, player_id, discord_username, rp_type');
    def := replace(def,
      'select p_session_id, c.id, c.name, c.first_name, c.player_id, p.discord_username',
      'select p_session_id, c.id, c.name, c.first_name, c.player_id, p.discord_username, (select s.rp_type from public.rp_sessions s where s.id = p_session_id)');
    execute def;
  end if;

  def := pg_get_functiondef('public.get_character_rp_listing(uuid)'::regprocedure);
  if position('rp_type' in def)=0 then
    def := replace(def,
      '''id'', s.id, ''status'', s.status, ''location'', s.location,',
      '''id'', s.id, ''rp_type'', s.rp_type, ''status'', s.status, ''location'', s.location,');
    execute def;
  end if;

  def := pg_get_functiondef('public.get_admin_rp_listing()'::regprocedure);
  if position('rp_type' in def)=0 then
    def := replace(def,
      '''id'', s.id,' || nl || '        ''status'', s.status,',
      '''id'', s.id,' || nl || '        ''rp_type'', s.rp_type,' || nl || '        ''status'', s.status,');
    execute def;
  end if;
end $$;