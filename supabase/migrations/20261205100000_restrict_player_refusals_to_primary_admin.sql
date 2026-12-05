-- Only the primary Sterling administrator may refuse or revoke a player's access.
-- All administrators can continue accepting pending players and managing characters.

create or replace function public.is_primary_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select (select auth.uid()) = '1f601d44-0ece-4521-9e27-068ac388042f'::uuid;
$function$;

revoke all on function public.is_primary_admin() from public;
grant execute on function public.is_primary_admin() to authenticated;

create or replace function public.admin_set_player_status(
  p_player_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not public.is_admin() then
    raise exception 'Accès réservé à l’administration.';
  end if;

  if p_status = 'rejected' and not public.is_primary_admin() then
    raise exception 'Seule l’administration principale peut refuser un accès.';
  end if;

  if p_status not in ('pending', 'approved', 'rejected') then
    raise exception 'Statut de joueur invalide.';
  end if;

  if p_status = 'rejected' then
    delete from public.characters
    where player_id = p_player_id;
  end if;

  update public.players
  set registration_status = p_status
  where id = p_player_id;

  if not found then
    raise exception 'Joueur introuvable.';
  end if;
end;
$function$;

revoke all on function public.admin_set_player_status(uuid, text) from public;
grant execute on function public.admin_set_player_status(uuid, text) to authenticated;
