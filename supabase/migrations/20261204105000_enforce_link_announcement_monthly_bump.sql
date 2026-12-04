create or replace function public.enforce_link_announcement_monthly_bump()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.last_bumped_at is distinct from old.last_bumped_at then
    if coalesce(old.last_bumped_at, old.created_at) + interval '1 month' > now() then
      raise exception 'Cette demande ne peut être remontée qu’une fois par mois.';
    end if;

    new.last_bumped_at := now();
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_link_announcement_monthly_bump() from public, anon, authenticated;

drop trigger if exists enforce_link_announcement_monthly_bump on public.link_announcements;
create trigger enforce_link_announcement_monthly_bump
before update of last_bumped_at on public.link_announcements
for each row
execute function public.enforce_link_announcement_monthly_bump();
