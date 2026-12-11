create table if not exists public.university_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  description text,
  banner_url text,
  starts_at timestamptz not null,
  ends_at timestamptz,
  location text,
  status text not null default 'scheduled' check (status in ('scheduled','active','completed','cancelled')),
  features jsonb not null default '{"voting":false,"werewolf":false}'::jsonb,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
alter table public.university_events enable row level security;
grant select, insert, update, delete on public.university_events to authenticated;
create policy "Approved members can view university events" on public.university_events for select to authenticated using (public.is_admin() or exists (select 1 from public.players p where p.id = auth.uid() and p.registration_status = 'approved'));
create policy "Admins can create university events" on public.university_events for insert to authenticated with check (public.is_admin() and created_by = auth.uid());
create policy "Admins can update university events" on public.university_events for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins can delete university events" on public.university_events for delete to authenticated using (public.is_admin());
alter table public.agenda_events alter column created_by_character_id drop not null;
alter table public.agenda_events add column if not exists university_event_id uuid references public.university_events(id) on delete cascade;
create unique index if not exists agenda_events_university_event_id_key on public.agenda_events(university_event_id) where university_event_id is not null;
create or replace function public.sync_university_event_to_agenda() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then delete from public.agenda_events where university_event_id = old.id; return old; end if;
  if new.status = 'cancelled' then delete from public.agenda_events where university_event_id = new.id; return new; end if;
  insert into public.agenda_events (title, description, event_type, scope_name, starts_at, ends_at, location, created_by_character_id, university_event_id)
  values (new.title, new.description, 'university', 'Sterling University', new.starts_at, new.ends_at, new.location, null, new.id)
  on conflict (university_event_id) where university_event_id is not null do update set title=excluded.title, description=excluded.description, starts_at=excluded.starts_at, ends_at=excluded.ends_at, location=excluded.location, updated_at=now();
  return new;
end; $$;
create trigger sync_university_event_to_agenda_trigger after insert or update of title, description, starts_at, ends_at, location, status or delete on public.university_events for each row execute function public.sync_university_event_to_agenda();
create or replace function public.touch_university_event_updated_at() returns trigger language plpgsql set search_path = public as $$ begin new.updated_at=now(); return new; end; $$;
create trigger touch_university_event_updated_at_trigger before update on public.university_events for each row execute function public.touch_university_event_updated_at();
alter table public.agenda_events
  drop constraint if exists agenda_events_event_type_check;
alter table public.agenda_events
  add constraint agenda_events_event_type_check
  check (event_type = any (array['house'::text,'activity'::text,'course'::text,'university'::text]));
