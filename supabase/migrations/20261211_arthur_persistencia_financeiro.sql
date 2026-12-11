-- Arthur 3.0: persistência adicional para o novo agente.
-- Seguro para aplicar depois de 01_schema.sql: cria somente tabelas/vista novas.
-- Nenhuma tabela histórica importada é limpa, substituída ou atualizada.

begin;

create table if not exists public.financeiro_lancamentos (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in (
    'saldo_inicial', 'conta_pagar', 'conta_receber', 'salario',
    'retirada', 'entrada_caixa', 'saida_caixa'
  )),
  descricao text not null,
  categoria text,
  favorecido text,
  documento text,
  competencia date,
  vencimento date,
  data_movimento date not null default current_date,
  valor numeric(14,2) not null check (valor > 0),
  status text not null default 'aberto' check (status in (
    'aberto', 'pago', 'recebido', 'confirmado', 'cancelado'
  )),
  forma_pagamento text,
  conta_bancaria text,
  observacao text,
  origem text not null default 'Arthur 3.0',
  idempotency_key uuid unique,
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists idx_financeiro_lancamentos_data
  on public.financeiro_lancamentos (data_movimento desc);
create index if not exists idx_financeiro_lancamentos_vencimento
  on public.financeiro_lancamentos (vencimento);
create index if not exists idx_financeiro_lancamentos_tipo_status
  on public.financeiro_lancamentos (tipo, status);
create index if not exists idx_financeiro_lancamentos_conta
  on public.financeiro_lancamentos (conta_bancaria, data_movimento);

create table if not exists public.arthur_memorias (
  id bigint generated always as identity primary key,
  categoria text not null,
  chave text not null,
  conteudo text not null,
  fonte text not null default 'solicitado pelo usuário',
  ativo boolean not null default true,
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (categoria, chave)
);

-- Histórico por usuário: mantém as conversas do agente após sair/atualizar.
create table if not exists public.arthur_conversas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  titulo text not null default 'Nova conversa',
  pasta text not null default '💲 Financeiro',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
-- Adiciona a organização por pastas também em instalações já existentes.
alter table public.arthur_conversas
  add column if not exists pasta text not null default '💲 Financeiro';
create index if not exists idx_arthur_conversas_usuario_data
  on public.arthur_conversas (usuario_id, atualizado_em desc);
create index if not exists idx_arthur_conversas_usuario_pasta_data
  on public.arthur_conversas (usuario_id, pasta, atualizado_em desc);

create table if not exists public.arthur_mensagens (
  id bigint generated always as identity primary key,
  conversa_id uuid not null,
  usuario_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  request_id text not null,
  papel text not null check (papel in ('user', 'assistant')),
  conteudo text not null,
  anexo jsonb,
  criado_em timestamptz not null default now(),
  unique (request_id, papel)
);
create index if not exists idx_arthur_mensagens_conversa
  on public.arthur_mensagens (usuario_id, conversa_id, criado_em);

-- Mantém acessíveis conversas que já foram salvas antes da lista de chats.
insert into public.arthur_conversas (id, usuario_id, titulo, criado_em, atualizado_em)
select distinct on (conversa_id, usuario_id)
  conversa_id, usuario_id, left(conteudo, 72), criado_em, criado_em
from public.arthur_mensagens
where papel = 'user'
order by conversa_id, usuario_id, criado_em asc
on conflict (id) do nothing;

create table if not exists public.arthur_auditoria (
  id bigint generated always as identity primary key,
  tabela text not null,
  registro_id text,
  acao text not null,
  usuario_id uuid,
  antes jsonb,
  depois jsonb,
  criado_em timestamptz not null default now()
);

create index if not exists idx_arthur_auditoria_tabela_registro
  on public.arthur_auditoria (tabela, registro_id, criado_em desc);

-- Row Level Security: usuários autenticados do Arthur 3.0 podem usar os dados
-- compartilhados da empresa. Nenhuma política de DELETE é concedida.
alter table public.financeiro_lancamentos enable row level security;
alter table public.arthur_memorias enable row level security;
alter table public.arthur_auditoria enable row level security;
alter table public.arthur_mensagens enable row level security;
alter table public.arthur_conversas enable row level security;

grant select, insert, update on public.financeiro_lancamentos to authenticated;
grant select, insert, update on public.arthur_memorias to authenticated;
grant select on public.arthur_auditoria to authenticated;
grant select, insert on public.arthur_mensagens to authenticated;
grant select, insert, update on public.arthur_conversas to authenticated;
grant usage, select on sequence
  public.financeiro_lancamentos_id_seq,
  public.arthur_memorias_id_seq,
  public.arthur_auditoria_id_seq,
  public.arthur_mensagens_id_seq
to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='financeiro_lancamentos' and policyname='financeiro_lancamentos_autenticados') then
    create policy financeiro_lancamentos_autenticados on public.financeiro_lancamentos
      for all to authenticated using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='arthur_memorias' and policyname='arthur_memorias_autenticados') then
    create policy arthur_memorias_autenticados on public.arthur_memorias
      for all to authenticated using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='arthur_auditoria' and policyname='arthur_auditoria_leitura') then
    create policy arthur_auditoria_leitura on public.arthur_auditoria
      for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='arthur_mensagens' and policyname='arthur_mensagens_proprias') then
    create policy arthur_mensagens_proprias on public.arthur_mensagens
      for all to authenticated using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='arthur_conversas' and policyname='arthur_conversas_proprias') then
    create policy arthur_conversas_proprias on public.arthur_conversas
      for all to authenticated using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
  end if;
end $$;

create or replace function public.arthur_set_atualizado_em()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.atualizado_em = now();
  return new;
end;
$$;

create or replace function public.arthur_registrar_auditoria()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.arthur_auditoria (tabela, registro_id, acao, usuario_id, depois)
    values (tg_table_name, new.id::text, 'INSERT', auth.uid(), to_jsonb(new));
    return new;
  elsif tg_op = 'UPDATE' then
    insert into public.arthur_auditoria (tabela, registro_id, acao, usuario_id, antes, depois)
    values (tg_table_name, new.id::text, 'UPDATE', auth.uid(), to_jsonb(old), to_jsonb(new));
    return new;
  else
    insert into public.arthur_auditoria (tabela, registro_id, acao, usuario_id, antes)
    values (tg_table_name, old.id::text, 'DELETE', auth.uid(), to_jsonb(old));
    return old;
  end if;
end;
$$;

drop trigger if exists trg_financeiro_lancamentos_atualizado on public.financeiro_lancamentos;
create trigger trg_financeiro_lancamentos_atualizado
  before update on public.financeiro_lancamentos
  for each row execute function public.arthur_set_atualizado_em();

drop trigger if exists trg_arthur_memorias_atualizado on public.arthur_memorias;
create trigger trg_arthur_memorias_atualizado
  before update on public.arthur_memorias
  for each row execute function public.arthur_set_atualizado_em();

drop trigger if exists trg_financeiro_lancamentos_auditoria on public.financeiro_lancamentos;
create trigger trg_financeiro_lancamentos_auditoria
  after insert or update or delete on public.financeiro_lancamentos
  for each row execute function public.arthur_registrar_auditoria();

drop trigger if exists trg_arthur_memorias_auditoria on public.arthur_memorias;
create trigger trg_arthur_memorias_auditoria
  after insert or update or delete on public.arthur_memorias
  for each row execute function public.arthur_registrar_auditoria();

-- Saldo atual calculado apenas a partir de saldo inicial e movimentos
-- confirmados/pagos/recebidos. Fotografias históricas não entram no cálculo.
create or replace view public.v_arthur_saldo_caixa
with (security_invoker = true)
as
select
  conta_bancaria,
  sum(case
    when tipo = 'saldo_inicial' and status <> 'cancelado' then valor
    when tipo in ('conta_receber', 'entrada_caixa') and status in ('recebido', 'confirmado') then valor
    when tipo in ('conta_pagar', 'salario', 'retirada', 'saida_caixa') and status = 'pago' then -valor
    else 0
  end)::numeric(14,2) as saldo,
  max(data_movimento) filter (where status <> 'cancelado') as atualizado_ate
from public.financeiro_lancamentos
group by conta_bancaria;

grant select on public.v_arthur_saldo_caixa to authenticated;

commit;
