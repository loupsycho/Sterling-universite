-- Allow up to four outfit photos per character and event.
alter table public.event_outfits
  drop constraint if exists event_outfits_event_id_character_id_key;

alter table public.event_outfits
  add column if not exists order_index integer not null default 0;

create unique index if not exists event_outfits_character_order_unique
  on public.event_outfits(event_id, character_id, order_index);

create or replace function public.enforce_event_outfit_photo_limit()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.event_id::text || ':' || new.character_id::text, 0));

  if tg_op = 'INSERT' and (
    select count(*)
    from public.event_outfits o
    where o.event_id = new.event_id
      and o.character_id = new.character_id
  ) >= 4 then
    raise exception 'Tu peux déposer quatre photos maximum pour cette tenue.';
  end if;

  return new;
end;
$$;

drop trigger if exists event_outfits_photo_limit on public.event_outfits;
create trigger event_outfits_photo_limit
before insert on public.event_outfits
for each row execute function public.enforce_event_outfit_photo_limit();

drop policy if exists "Characters can delete their event outfits" on public.event_outfits;
create policy "Characters can delete their event outfits"
on public.event_outfits
for delete to authenticated
using (
  exists (
    select 1
    from public.characters c
    where c.id = character_id and c.player_id = auth.uid()
  )
);

grant delete on public.event_outfits to authenticated;
