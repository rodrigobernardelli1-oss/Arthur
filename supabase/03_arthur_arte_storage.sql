-- Arthur 3.0 · armazenamento privado para Conferência de Artes
-- Execute no Supabase > SQL Editor > New query.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'arthur-arte',
  'arthur-arte',
  false,
  12582912,
  array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
)
on conflict (id) do update
set public = false,
    file_size_limit = 12582912,
    allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];

drop policy if exists "arthur_arte_insert_own" on storage.objects;
create policy "arthur_arte_insert_own"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'arthur-arte'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "arthur_arte_select_own" on storage.objects;
create policy "arthur_arte_select_own"
on storage.objects for select to authenticated
using (
  bucket_id = 'arthur-arte'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
