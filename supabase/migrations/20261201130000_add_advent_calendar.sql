-- Calendrier de l'Avent Sterling University — édition décembre 2026
create table if not exists public.advent_calendar_openings (
  player_id uuid not null references auth.users(id) on delete cascade,
  day_number smallint not null check (day_number between 1 and 24),
  display_name text not null default 'Membre',
  answer_text text,
  is_correct boolean,
  opened_at timestamptz not null default now(),
  answered_at timestamptz,
  primary key (player_id, day_number)
);

alter table public.advent_calendar_openings enable row level security;
grant select, insert on public.advent_calendar_openings to authenticated;

create or replace function public.set_advent_display_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select coalesce(
    nullif(u.raw_user_meta_data ->> 'global_name', ''),
    nullif(u.raw_user_meta_data ->> 'username', ''),
    nullif(u.raw_user_meta_data ->> 'full_name', ''),
    'Membre'
  )
  into new.display_name
  from auth.users u
  where u.id = new.player_id;

  if new.display_name is null then
    new.display_name := 'Membre';
  end if;

  if (timezone('Europe/Paris', now()))::date < date '2026-12-01'
     or (timezone('Europe/Paris', now()))::date > date '2026-12-31'
     or new.day_number > extract(day from timezone('Europe/Paris', now())) then
    raise exception 'Cette case n''est pas encore disponible.';
  end if;

  return new;
end;
$$;

drop trigger if exists set_advent_display_name_before_insert on public.advent_calendar_openings;
create trigger set_advent_display_name_before_insert
before insert on public.advent_calendar_openings
for each row execute function public.set_advent_display_name();

drop policy if exists "Players can open their own advent cases" on public.advent_calendar_openings;
create policy "Players can open their own advent cases"
on public.advent_calendar_openings
for insert
to authenticated
with check (
  player_id = auth.uid()
  and (timezone('Europe/Paris', now()))::date between date '2026-12-01' and date '2026-12-31'
  and day_number <= extract(day from timezone('Europe/Paris', now()))
  and (
    public.is_admin()
    or exists (
      select 1 from public.players p
      where p.id = auth.uid() and p.registration_status = 'approved'
    )
  )
);

create or replace function public.can_view_advent_day(p_day_number smallint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.advent_calendar_openings own_opening
    where own_opening.player_id = auth.uid()
      and own_opening.day_number = p_day_number
      and (
        public.is_admin()
        or exists (
          select 1 from public.players p
          where p.id = auth.uid() and p.registration_status = 'approved'
        )
      )
  );
$$;

drop policy if exists "Players can view responses for cases they opened" on public.advent_calendar_openings;
create policy "Players can view responses for cases they opened"
on public.advent_calendar_openings
for select
to authenticated
using (public.can_view_advent_day(day_number));

create or replace function public.submit_advent_answer(
  p_day_number smallint,
  p_answer text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_correct boolean := null;
begin
  if auth.uid() is null or p_answer is null or length(trim(p_answer)) = 0 then
    return false;
  end if;

  if not public.is_admin() and not exists (
    select 1 from public.players p
    where p.id = auth.uid() and p.registration_status = 'approved'
  ) then
    return false;
  end if;

  if p_day_number not in (2, 3, 6, 7, 9, 12, 13, 16, 17, 20, 22) then
    return false;
  end if;

  if p_day_number in (3, 6, 9, 13, 16, 20) then
    v_correct := case p_day_number
      when 3 then trim(p_answer) = 'Canberra'
      when 6 then trim(p_answer) = '6'
      when 9 then trim(p_answer) = 'Pacifique'
      when 13 then trim(p_answer) = 'Léonard de Vinci'
      when 16 then trim(p_answer) = 'Mars'
      when 20 then trim(p_answer) = 'Grèce'
      else false
    end;
  end if;

  update public.advent_calendar_openings
  set answer_text = trim(p_answer),
      is_correct = v_correct,
      answered_at = now()
  where player_id = auth.uid()
    and day_number = p_day_number
    and answer_text is null;

  return found;
end;
$$;

revoke all on function public.submit_advent_answer(smallint, text) from public;
grant execute on function public.submit_advent_answer(smallint, text) to authenticated;
revoke all on function public.can_view_advent_day(smallint) from public;
grant execute on function public.can_view_advent_day(smallint) to authenticated;

create table if not exists public.advent_new_year_views (
  player_id uuid primary key references auth.users(id) on delete cascade,
  seen_at timestamptz not null default now()
);
alter table public.advent_new_year_views enable row level security;
revoke all on public.advent_new_year_views from anon, authenticated;

create or replace function public.claim_advent_new_year_message()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null
     or (timezone('Europe/Paris', now()))::date < date '2027-01-01' then
    return false;
  end if;

  insert into public.advent_new_year_views (player_id)
  values (auth.uid())
  on conflict (player_id) do nothing;

  return found;
end;
$$;

revoke all on function public.claim_advent_new_year_message() from public;
grant execute on function public.claim_advent_new_year_message() to authenticated;
