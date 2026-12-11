-- Admin group-photo manager: public image bucket and admin-only group editing.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('group-images', 'group-images', true, 5242880, array['image/jpeg','image/png','image/webp','image/gif','image/avif'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif','image/avif'];

drop policy if exists "Admins can read all group conversations" on public.group_conversations;
create policy "Admins can read all group conversations"
on public.group_conversations for select
using (public.is_admin());

drop policy if exists "Admins can update group photos" on public.group_conversations;
create policy "Admins can update group photos"
on public.group_conversations for update
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "Public can view group images" on storage.objects;
create policy "Public can view group images"
on storage.objects for select
using (bucket_id = 'group-images');

drop policy if exists "Admins can upload group images" on storage.objects;
create policy "Admins can upload group images"
on storage.objects for insert
with check (bucket_id = 'group-images' and public.is_admin());

drop policy if exists "Admins can update group images" on storage.objects;
create policy "Admins can update group images"
on storage.objects for update
using (bucket_id = 'group-images' and public.is_admin())
with check (bucket_id = 'group-images' and public.is_admin());

drop policy if exists "Admins can delete group images" on storage.objects;
create policy "Admins can delete group images"
on storage.objects for delete
using (bucket_id = 'group-images' and public.is_admin());
