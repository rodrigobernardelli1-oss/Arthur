begin;

create table if not exists public.arthur_memoria_pagamentos (
  id bigint generated always as identity primary key,
  usuario_id uuid not null default auth.uid() references auth.users(id),
  chave text not null check (length(chave) between 1 and 200),
  request_id text not null,
  conversa_id uuid not null,
  favorecido text not null check (length(favorecido) between 2 and 200),
  documento text,
  efetivado_em date check (efetivado_em <> '1999-12-31'),
  vencimento date check (vencimento <> '1999-12-31'),
  valor numeric(14,2) check (valor > 0),
  banco text,
  parcial boolean not null default false,
  financeiro_id bigint references public.financeiro_lancamentos(id) on delete set null,
  origem text not null default 'Confirmado no chat',
  confirmado_em timestamptz not null default now(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (usuario_id,chave)
);
create index if not exists arthur_memoria_pagamentos_usuario_data
  on public.arthur_memoria_pagamentos(usuario_id,efetivado_em,id);
alter table public.arthur_memoria_pagamentos enable row level security;
revoke all on public.arthur_memoria_pagamentos from public,anon,authenticated;
grant select,insert,update on public.arthur_memoria_pagamentos to authenticated;
grant select on public.arthur_memoria_pagamentos to service_role;
drop policy if exists arthur_memoria_pagamentos_consulta on public.arthur_memoria_pagamentos;
create policy arthur_memoria_pagamentos_consulta on public.arthur_memoria_pagamentos for select
  to authenticated using (usuario_id=(select auth.uid()));
drop policy if exists arthur_memoria_pagamentos_insercao on public.arthur_memoria_pagamentos;
create policy arthur_memoria_pagamentos_insercao on public.arthur_memoria_pagamentos for insert to authenticated with check (
  usuario_id=(select auth.uid()) and exists (
    select 1 from public.arthur_mensagens m where m.usuario_id=(select auth.uid()) and m.conversa_id=arthur_memoria_pagamentos.conversa_id
     and m.request_id=arthur_memoria_pagamentos.request_id and m.papel='user'
  )
);
drop policy if exists arthur_memoria_pagamentos_atualizacao on public.arthur_memoria_pagamentos;
create policy arthur_memoria_pagamentos_atualizacao on public.arthur_memoria_pagamentos for update to authenticated
  using (usuario_id=(select auth.uid())) with check (
  usuario_id=(select auth.uid()) and exists (
    select 1 from public.arthur_mensagens m where m.usuario_id=(select auth.uid()) and m.conversa_id=arthur_memoria_pagamentos.conversa_id
     and m.request_id=arthur_memoria_pagamentos.request_id and m.papel='user'
  )
);
commit;
