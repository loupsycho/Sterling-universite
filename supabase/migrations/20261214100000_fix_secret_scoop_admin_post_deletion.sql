create or replace function public.delete_scoop_post(p_post_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer;
begin
  if not public.is_scoop_admin() then
    raise exception 'Accès administrateur requis pour supprimer une publication.';
  end if;
  delete from public.scoop_posts where id = p_post_id;
  get diagnostics deleted_count = row_count;
  return deleted_count > 0;
end;
$$;
revoke all on function public.delete_scoop_post(uuid) from public;
grant execute on function public.delete_scoop_post(uuid) to authenticated;