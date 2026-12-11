-- Notify every participating character (except the character who starts the RP).
alter table public.notifications
  drop constraint if exists notifications_source_app_check;

alter table public.notifications
  add constraint notifications_source_app_check
  check (source_app = any (array['messages','instagram','scoop','agenda','links','listing','sterling_portal']::text[]));

create or replace function public.notify_rp_participants_on_start()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_label text := concat_ws(' ', new.actor_first_name, new.actor_character_name);
begin
  if new.action <> 'begin' then
    return new;
  end if;

  insert into public.notifications (
    recipient_character_id,
    source_app,
    notification_type,
    title,
    body,
    related_id,
    is_read,
    actor_character_id
  )
  select
    rp.character_id,
    'listing',
    'rp_started',
    'Nouveau RP',
    actor_label || ' a lancé un RP auquel ton personnage participe.',
    new.session_id,
    false,
    new.actor_character_id
  from public.rp_participants rp
  where rp.session_id = new.session_id
    and rp.character_id is not null
    and rp.character_id is distinct from new.actor_character_id;

  return new;
end;
$$;

revoke all on function public.notify_rp_participants_on_start() from public, anon, authenticated;

drop trigger if exists rp_notify_participants_on_start on public.rp_session_events;
create trigger rp_notify_participants_on_start
after insert on public.rp_session_events
for each row
when (new.action = 'begin')
execute function public.notify_rp_participants_on_start();
