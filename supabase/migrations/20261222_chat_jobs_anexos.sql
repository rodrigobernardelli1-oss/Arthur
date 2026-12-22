-- Execução de respostas no servidor e anexos privados do chat.
create table if not exists public.arthur_chat_jobs (
  id uuid primary key,
  usuario_id uuid not null references auth.users(id) on delete cascade,
  conversa_id uuid not null references public.arthur_conversas(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued','running','complete','cancelled','error')),
  progresso text not null default 'Aguardando início',
  payload jsonb not null,
  erro text,
  resultado jsonb,
  iniciado_em timestamptz,
  atualizado_em timestamptz not null default now(),
  criado_em timestamptz not null default now()
);
create index if not exists arthur_chat_jobs_user_chat on public.arthur_chat_jobs(usuario_id,conversa_id,criado_em desc);
alter table public.arthur_chat_jobs enable row level security;
drop policy if exists arthur_chat_jobs_own on public.arthur_chat_jobs;
create policy arthur_chat_jobs_own on public.arthur_chat_jobs for all to authenticated
  using (usuario_id=auth.uid()) with check (usuario_id=auth.uid());
grant select,insert,update,delete on public.arthur_chat_jobs to authenticated;

insert into storage.buckets(id,name,public,file_size_limit)
values ('arthur-anexos','arthur-anexos',false,15728640)
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit;
drop policy if exists arthur_anexos_own on storage.objects;
create policy arthur_anexos_own on storage.objects for all to authenticated
using (bucket_id='arthur-anexos' and (storage.foldername(name))[1]=auth.uid()::text)
with check (bucket_id='arthur-anexos' and (storage.foldername(name))[1]=auth.uid()::text);

update public.arthur_conversas set titulo='💲 Financeiro Total'
where id='95a7e7f2-1ccb-4d6d-bacc-24347f65e4f0' and titulo='Financeiro Total';
