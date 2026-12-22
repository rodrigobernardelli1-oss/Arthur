begin;
alter table public.arthur_suporte_mensagens
 add column if not exists resposta_a uuid references public.arthur_suporte_mensagens(id) on delete set null;
create table if not exists public.arthur_suporte_favoritos (
 usuario_id uuid not null references auth.users(id) on delete cascade,
 mensagem_id uuid not null references public.arthur_suporte_mensagens(id) on delete cascade,
 criado_em timestamptz not null default now(),
 primary key(usuario_id,mensagem_id)
);
alter table public.arthur_suporte_favoritos enable row level security;
revoke all on public.arthur_suporte_favoritos from anon,authenticated;
grant all on public.arthur_suporte_favoritos to service_role;
commit;
