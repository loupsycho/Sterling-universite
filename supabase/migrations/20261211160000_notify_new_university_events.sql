-- Notify every character when a new university event is created.
alter table public.notifications drop constraint if exists notifications_source_app_check;
alter table public.notifications add constraint notifications_source_app_check
check (source_app = any (array['messages','instagram','scoop','agenda','links','listing','sterling_portal','events']::text[]));

create or replace function public.notify_characters_new_university_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (
    recipient_character_id, source_app, notification_type, title, body, related_id
  )
  select
    c.id,
    'events',
    'university_event_new',
    'Nouvel événement',
    'Un nouvel événement est disponible : ' || new.title,
    new.id
  from public.characters c;
  return new;
end;
$$;

drop trigger if exists university_event_new_notification on public.university_events;
create trigger university_event_new_notification
after insert on public.university_events
for each row
execute function public.notify_characters_new_university_event();
