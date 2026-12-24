begin;
alter table public.arthur_acoes_pendentes drop constraint if exists arthur_acoes_pendentes_acao_check;
alter table public.arthur_acoes_pendentes add constraint arthur_acoes_pendentes_acao_check
 check (acao in ('criar_financeiro','baixar_financeiro','registrar_setor','atualizar_setor','excluir_financeiro','excluir_setor','salvar_padrao','salvar_fornecedor','salvar_os_memoria'));

create table if not exists public.arthur_memoria_os (
  id bigint generated always as identity primary key,
  usuario_id uuid not null references auth.users(id),
  numero text not null check (numero ~ '^[0-9]{6,9}$'),
  cliente text, descricao text, entrega_prevista date, quantidade integer, valor numeric(14,2),
  situacao text not null check (situacao in ('confirmada','documental','divergente','entregue','fora_producao','historico')),
  observacao text, fonte text, conversa_id uuid, request_id text,
  arquivo_id text check (arquivo_id ~ '^[0-9]+:[0-9]+$'),
  library_id text check (library_id ~ '^libfile_[a-zA-Z0-9]+$'),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique(usuario_id,numero)
);
alter table public.arthur_memoria_os enable row level security;
revoke all on public.arthur_memoria_os from public,anon,authenticated;
grant select on public.arthur_memoria_os to authenticated;
grant all on public.arthur_memoria_os to service_role;
drop policy if exists memoria_os_leitura on public.arthur_memoria_os;
create policy memoria_os_leitura on public.arthur_memoria_os for select to authenticated using (usuario_id=(select auth.uid()));

create or replace function public.arthur_confirmar_os_memoria(p_id uuid,p_confirmar boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  u uuid := auth.uid();
  a public.arthur_acoes_pendentes%rowtype;
  chat uuid;
  item jsonb;
  n text;
  ids bigint[] := '{}';
  row_id bigint;
  file_ref text;
begin
  if u is null then raise exception 'Sessão expirada'; end if;
  select * into a from public.arthur_acoes_pendentes
    where id=p_id and usuario_id=u and acao='salvar_os_memoria' for update;
  if not found then raise exception 'Proposta de OS não encontrada'; end if;
  if a.status<>'pendente' then return jsonb_build_object('status',a.status,'resultado',a.resultado); end if;
  if p_confirmar is not true then
    update public.arthur_acoes_pendentes set status='cancelada',concluido_em=now() where id=p_id;
    return jsonb_build_object('status','cancelada');
  end if;
  select conversa_id into chat from public.arthur_mensagens
    where usuario_id=u and request_id=a.request_id and papel='user' limit 1;
  if chat is null then raise exception 'A conversa de origem da OS não foi encontrada'; end if;
  if jsonb_typeof(a.dados->'ordens') is distinct from 'array' or jsonb_array_length(a.dados->'ordens') not between 1 and 200 then
    raise exception 'Lote de OS inválido';
  end if;
  for item in select value from jsonb_array_elements(a.dados->'ordens') loop
    n := item->>'numero';
    if n is null or n !~ '^[0-9]{6,9}$' then raise exception 'Número de OS inválido'; end if;
    select id into file_ref from public.arthur_arquivos_memoria
      where usuario_id=u and conversa_id=chat and request_id=a.request_id and papel='user'
        and caminho is not null and bucket=item->>'bucket' and caminho=item->>'caminho'
        and (mime_type='application/pdf' or nome ilike '%.pdf') limit 1;
    insert into public.arthur_memoria_os as saved(usuario_id,numero,cliente,descricao,entrega_prevista,quantidade,valor,situacao,fonte,conversa_id,request_id,arquivo_id)
    values(u,n,nullif(left(item->>'cliente',180),''),nullif(left(item->>'descricao',300),''),nullif(item->>'entrega','')::date,
      nullif(item->>'quantidade','')::integer,nullif(item->>'valor','')::numeric,'confirmada','Confirmada pelo usuário no chat',chat,a.request_id,file_ref)
    on conflict(usuario_id,numero) do update set
      cliente=coalesce(saved.cliente,excluded.cliente),descricao=coalesce(saved.descricao,excluded.descricao),
      entrega_prevista=coalesce(saved.entrega_prevista,excluded.entrega_prevista),quantidade=coalesce(saved.quantidade,excluded.quantidade),
      valor=coalesce(saved.valor,excluded.valor),arquivo_id=coalesce(excluded.arquivo_id,saved.arquivo_id),
      situacao=case when saved.situacao in ('entregue','fora_producao','divergente') then saved.situacao
        when (saved.cliente is not null and excluded.cliente is not null and lower(saved.cliente)<>lower(excluded.cliente))
          or (saved.descricao is not null and excluded.descricao is not null and lower(saved.descricao)<>lower(excluded.descricao))
          or (saved.entrega_prevista is not null and excluded.entrega_prevista is not null and saved.entrega_prevista<>excluded.entrega_prevista)
          or (saved.quantidade is not null and excluded.quantidade is not null and saved.quantidade<>excluded.quantidade)
          or (saved.valor is not null and excluded.valor is not null and saved.valor<>excluded.valor)
        then 'divergente' else 'confirmada' end,
      observacao=case when saved.situacao in ('entregue','fora_producao','divergente') then saved.observacao
        when (saved.valor is not null and excluded.valor is not null and saved.valor<>excluded.valor)
        then 'Novo valor informado: R$ '||excluded.valor||'. Valor cadastrado preservado.' else saved.observacao end,
      conversa_id=excluded.conversa_id,request_id=excluded.request_id,atualizado_em=now()
    returning id into row_id;
    if not row_id=any(ids) then ids:=array_append(ids,row_id); end if;
  end loop;
  update public.arthur_acoes_pendentes set status='confirmada',concluido_em=now(),
    resultado=jsonb_build_object('tabela','arthur_memoria_os','id',ids[1],'ids',ids)
    where id=p_id returning * into a;
  return jsonb_build_object('status',a.status,'resultado',a.resultado);
end;
$$;
revoke all on function public.arthur_confirmar_os_memoria(uuid,boolean) from public,anon,authenticated;
grant execute on function public.arthur_confirmar_os_memoria(uuid,boolean) to authenticated;
commit;
