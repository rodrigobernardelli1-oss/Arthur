-- Preferências privadas de apresentação das respostas do chat.
create table if not exists public.arthur_resposta_interface (
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  request_id text not null,
  conversa_id uuid not null references public.arthur_conversas(id) on delete cascade,
  dados jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now(),
  primary key (usuario_id, request_id)
);
create index if not exists idx_arthur_resposta_interface_conversa on public.arthur_resposta_interface (usuario_id, conversa_id);
alter table public.arthur_resposta_interface enable row level security;
grant select, insert, update on public.arthur_resposta_interface to authenticated;
drop policy if exists arthur_resposta_interface_propria on public.arthur_resposta_interface;
create policy arthur_resposta_interface_propria on public.arthur_resposta_interface
  for all to authenticated using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
