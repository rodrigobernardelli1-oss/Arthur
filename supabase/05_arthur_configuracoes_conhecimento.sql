-- Arthur 3.0 · Configurações, módulos do agente, conhecimento e avisos
-- Execute uma vez em Supabase > SQL Editor > New query.
begin;

create table if not exists public.arthur_base_conhecimento (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null default 'MEGA_SUL' check (empresa_id = 'MEGA_SUL'),
  titulo text not null check (char_length(titulo) between 2 and 160),
  modulo text not null default 'Conhecimento geral',
  arquivo_nome text,
  conteudo text not null check (char_length(conteudo) between 1 and 60000),
  search_text text not null default '',
  ativo boolean not null default true,
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now()
);
create index if not exists arthur_base_conhecimento_empresa_data_idx
  on public.arthur_base_conhecimento (empresa_id, criado_em desc);
create index if not exists arthur_base_conhecimento_empresa_modulo_idx
  on public.arthur_base_conhecimento (empresa_id, modulo, ativo);
create index if not exists arthur_base_conhecimento_search_idx
  on public.arthur_base_conhecimento using gin (to_tsvector('simple', search_text));

create table if not exists public.arthur_modulos (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null default 'MEGA_SUL' check (empresa_id = 'MEGA_SUL'),
  nome text not null check (char_length(nome) between 2 and 40),
  icone text not null default '📁' check (char_length(icone) <= 8),
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  constraint arthur_modulos_empresa_nome_unique unique (empresa_id, nome)
);

create table if not exists public.arthur_avisos_sistema (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null default 'MEGA_SUL' check (empresa_id = 'MEGA_SUL'),
  versao text not null,
  titulo text not null,
  mensagem text not null,
  nivel text not null default 'info' check (nivel in ('info', 'success', 'warning')),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  constraint arthur_avisos_sistema_versao_titulo_unique unique (empresa_id, versao, titulo)
);

alter table public.arthur_base_conhecimento enable row level security;
alter table public.arthur_modulos enable row level security;
alter table public.arthur_avisos_sistema enable row level security;

drop policy if exists "arthur_conhecimento_read_company" on public.arthur_base_conhecimento;
create policy "arthur_conhecimento_read_company" on public.arthur_base_conhecimento
  for select to authenticated using (empresa_id = 'MEGA_SUL');
drop policy if exists "arthur_conhecimento_insert_company" on public.arthur_base_conhecimento;
create policy "arthur_conhecimento_insert_company" on public.arthur_base_conhecimento
  for insert to authenticated with check (empresa_id = 'MEGA_SUL');
drop policy if exists "arthur_conhecimento_update_company" on public.arthur_base_conhecimento;
create policy "arthur_conhecimento_update_company" on public.arthur_base_conhecimento
  for update to authenticated using (empresa_id = 'MEGA_SUL') with check (empresa_id = 'MEGA_SUL');

drop policy if exists "arthur_modulos_read_company" on public.arthur_modulos;
create policy "arthur_modulos_read_company" on public.arthur_modulos
  for select to authenticated using (empresa_id = 'MEGA_SUL');
drop policy if exists "arthur_modulos_insert_company" on public.arthur_modulos;
create policy "arthur_modulos_insert_company" on public.arthur_modulos
  for insert to authenticated with check (empresa_id = 'MEGA_SUL');

drop policy if exists "arthur_avisos_read_company" on public.arthur_avisos_sistema;
create policy "arthur_avisos_read_company" on public.arthur_avisos_sistema
  for select to authenticated using (empresa_id = 'MEGA_SUL');

grant select, insert, update on public.arthur_base_conhecimento to authenticated;
grant select, insert on public.arthur_modulos to authenticated;
grant select on public.arthur_avisos_sistema to authenticated;

insert into public.arthur_avisos_sistema (empresa_id, versao, titulo, mensagem, nivel)
values
  ('MEGA_SUL', '3.1.0', 'Configurações e base de conhecimento',
   'A nova área de configurações reúne senha, aparência, documentos pesquisáveis pelo Arthur, pastas de módulos, integrações e avisos do sistema.',
   'success')
on conflict (empresa_id, versao, titulo) do nothing;

commit;
