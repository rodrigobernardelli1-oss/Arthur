-- Notificações push. Acesso apenas pelo servidor autenticado do Arthur.
begin;
create table if not exists public.arthur_push_subscriptions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 endpoint text not null unique,
 subscription jsonb not null,
 preferences jsonb not null default '{}'::jsonb,
 updated_at timestamptz not null default now()
);
create index if not exists arthur_push_sub_user on public.arthur_push_subscriptions(user_id);
create table if not exists public.arthur_push_deliveries (
 subscription_id uuid not null references public.arthur_push_subscriptions(id) on delete cascade,
 local_day date not null,
 claimed_at timestamptz not null default now(),
 sent_at timestamptz,
 primary key(subscription_id,local_day)
);
alter table public.arthur_push_subscriptions enable row level security;
alter table public.arthur_push_deliveries enable row level security;
revoke all on public.arthur_push_subscriptions, public.arthur_push_deliveries from anon, authenticated;
grant all on public.arthur_push_subscriptions, public.arthur_push_deliveries to service_role;
commit;
