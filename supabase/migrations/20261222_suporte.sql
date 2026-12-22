begin;
create table if not exists public.arthur_suporte_conversas (
 id uuid primary key default gen_random_uuid(),
 usuario_id uuid not null unique references auth.users(id) on delete cascade,
 nome text not null, criado_em timestamptz not null default now()
);
create table if not exists public.arthur_suporte_mensagens (
 id uuid primary key default gen_random_uuid(),
 conversa_id uuid not null references public.arthur_suporte_conversas(id) on delete cascade,
 autor_id uuid not null references auth.users(id),
 origem text not null check (origem in ('usuario','suporte')),
 tipo text not null default 'mensagem' check (tipo in ('mensagem','melhoria')),
 texto text not null, arquivos jsonb not null default '[]'::jsonb,
 situacao text not null default 'aberta' check (situacao in ('aberta','feita','aprovada')),
 criado_em timestamptz not null default now(),
 entregue_em timestamptz, visto_em timestamptz
);
create index if not exists arthur_suporte_mensagens_conversa on public.arthur_suporte_mensagens(conversa_id,criado_em,id);
create table if not exists public.arthur_suporte_presenca (
 usuario_id uuid primary key references auth.users(id) on delete cascade,
 visto_em timestamptz not null default now(), digitando_ate timestamptz, suporte boolean not null default false
);
alter table public.arthur_suporte_conversas enable row level security;
alter table public.arthur_suporte_mensagens enable row level security;
alter table public.arthur_suporte_presenca enable row level security;
revoke all on public.arthur_suporte_conversas,public.arthur_suporte_mensagens,public.arthur_suporte_presenca from anon,authenticated;
grant all on public.arthur_suporte_conversas,public.arthur_suporte_mensagens,public.arthur_suporte_presenca to service_role;
commit;
