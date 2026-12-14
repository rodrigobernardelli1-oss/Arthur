-- Arthur 3.0 · histórico compartilhado e pesquisável de Conferência de Artes
-- Execute uma vez em Supabase > SQL Editor > New query.
-- O registro é compartilhado pela empresa para que qualquer pasta/chat consiga recuperá-lo.
create table if not exists public.arthur_conferencias_arte (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null default 'MEGA_SUL' check (empresa_id = 'MEGA_SUL'),
  request_id text not null,
  conversa_id text,
  cliente text,
  referencia text,
  ordem_servico text,
  produto text,
  arquivos jsonb not null default '[]'::jsonb,
  status text not null default 'REVISAR'
    check (status in ('LIBERAR', 'NAO_LIBERAR', 'REVISAR', 'REALIZADA_SEM_PARECER_IMPORTADO')),
  resultado text not null,
  search_text text not null default '',
  data_conferencia date,
  origem text not null default 'Agente Arthur · Conferência de Artes',
  criado_por uuid references auth.users(id) on delete set null,
  criado_em timestamptz not null default now(),
  constraint arthur_conferencias_arte_empresa_request_unique unique (empresa_id, request_id)
);

create index if not exists arthur_conferencias_arte_os_idx
  on public.arthur_conferencias_arte (empresa_id, ordem_servico);
create index if not exists arthur_conferencias_arte_cliente_idx
  on public.arthur_conferencias_arte (empresa_id, cliente);
create index if not exists arthur_conferencias_arte_criado_idx
  on public.arthur_conferencias_arte (empresa_id, criado_em desc);
create index if not exists arthur_conferencias_arte_search_idx
  on public.arthur_conferencias_arte using gin (to_tsvector('simple', search_text));

alter table public.arthur_conferencias_arte enable row level security;

drop policy if exists "arthur_art_conference_read_company" on public.arthur_conferencias_arte;
create policy "arthur_art_conference_read_company"
  on public.arthur_conferencias_arte for select to authenticated
  using (empresa_id = 'MEGA_SUL');

drop policy if exists "arthur_art_conference_insert_company" on public.arthur_conferencias_arte;
create policy "arthur_art_conference_insert_company"
  on public.arthur_conferencias_arte for insert to authenticated
  with check (empresa_id = 'MEGA_SUL');

drop policy if exists "arthur_art_conference_update_company" on public.arthur_conferencias_arte;
create policy "arthur_art_conference_update_company"
  on public.arthur_conferencias_arte for update to authenticated
  using (empresa_id = 'MEGA_SUL')
  with check (empresa_id = 'MEGA_SUL');

grant select, insert, update on public.arthur_conferencias_arte to authenticated;

-- Rodrigo informou em 14/12/2026 que a conferência da Vest Prado já havia sido feita.
-- O relatório antigo não estava disponível para importação; esta linha não afirma aprovação/liberação.
insert into public.arthur_conferencias_arte (
  empresa_id, request_id, cliente, ordem_servico, arquivos, status, resultado, search_text, origem
)
select
  'MEGA_SUL',
  'legacy:vest-prado-005381',
  'Vest Prado',
  '005381',
  '[{"filename":"Vest prado Sacola REF 07 Dezembro 2026.pdf","mimeType":"application/pdf"}]'::jsonb,
  'REALIZADA_SEM_PARECER_IMPORTADO',
  'Rodrigo confirmou em 14/12/2026 que a arte da Vest Prado já foi conferida. O parecer técnico anterior, a data exata da conferência e a decisão final de liberação não estavam disponíveis para importação. Este registro confirma somente que a conferência ocorreu conforme informação de Rodrigo; não comprova aprovação ou liberação.',
  'Vest Prado 005381 conferência de arte conferida arte sacola REF 07 Dezembro 2026 PDF parecer técnico não importado liberação não confirmada',
  'Importação de legado · confirmação de Rodrigo em 14/12/2026'
where not exists (
  select 1
  from public.arthur_conferencias_arte c
  where c.empresa_id = 'MEGA_SUL'
    and c.request_id = 'legacy:vest-prado-005381'
);
