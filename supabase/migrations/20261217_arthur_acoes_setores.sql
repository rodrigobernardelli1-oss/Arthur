-- Propostas exigem confirmação explícita. Fotografias históricas permanecem intactas.
begin;
create table if not exists public.arthur_acoes_pendentes (
 id uuid primary key, usuario_id uuid not null references auth.users(id),
 request_id text not null, acao text not null check (acao in ('criar_financeiro','baixar_financeiro','registrar_setor','atualizar_setor')),
 dados jsonb not null, resumo text not null,
 status text not null default 'pendente' check (status in ('pendente','confirmada','cancelada')),
 resultado jsonb, criado_em timestamptz not null default now(), concluido_em timestamptz
);
create index if not exists idx_arthur_acoes_request on public.arthur_acoes_pendentes(usuario_id,request_id);
create table if not exists public.arthur_registros_operacionais (
 id uuid primary key default gen_random_uuid(),
 setor text not null check (setor in ('producao','logistica','compras','comercial','auditoria','arte')),
 referencia text not null, descricao text not null, status text,
 data_referencia date, detalhes text, criado_por uuid not null references auth.users(id),
 criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now()
);
create index if not exists idx_arthur_registros_setor on public.arthur_registros_operacionais(setor,atualizado_em desc);
alter table public.arthur_acoes_pendentes enable row level security;
alter table public.arthur_registros_operacionais enable row level security;
drop policy if exists acoes_leitura on public.arthur_acoes_pendentes;
create policy acoes_leitura on public.arthur_acoes_pendentes for select to authenticated using (usuario_id=auth.uid());
drop policy if exists acoes_criacao on public.arthur_acoes_pendentes;
create policy acoes_criacao on public.arthur_acoes_pendentes for insert to authenticated with check (usuario_id=auth.uid() and status='pendente' and resultado is null);
drop policy if exists registros_leitura on public.arthur_registros_operacionais;
create policy registros_leitura on public.arthur_registros_operacionais for select to authenticated using (true);
grant select,insert on public.arthur_acoes_pendentes to authenticated;
grant select on public.arthur_registros_operacionais to authenticated;

drop trigger if exists trg_arthur_registros_auditoria on public.arthur_registros_operacionais;
create trigger trg_arthur_registros_auditoria after insert or update or delete on public.arthur_registros_operacionais
 for each row execute function public.arthur_registrar_auditoria();

-- Somente este RPC conclui ou cancela propostas. A operação e o status são atômicos.
create or replace function public.arthur_decidir_acao(p_id uuid, p_confirmar boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare a public.arthur_acoes_pendentes%rowtype; d jsonb; result jsonb; f public.financeiro_lancamentos%rowtype; rid uuid; v numeric; typ text; st text; dt date; existing_id bigint;
begin
 if auth.uid() is null then raise exception 'Sessão inválida'; end if;
 if p_confirmar is null then raise exception 'Confirmação inválida'; end if;
 select * into a from public.arthur_acoes_pendentes where id=p_id and usuario_id=auth.uid() for update;
 if not found then raise exception 'Proposta não encontrada'; end if;
 if a.status <> 'pendente' then return jsonb_build_object('status',a.status,'resultado',a.resultado); end if;
 if not p_confirmar then
   update public.arthur_acoes_pendentes set status='cancelada',concluido_em=now() where id=p_id;
   return jsonb_build_object('status','cancelada');
 end if;
 d:=a.dados;
 if a.acao='criar_financeiro' then
   typ:=d->>'tipo'; st:=coalesce(nullif(d->>'status',''),'aberto'); v:=(d->>'valor')::numeric;
   if typ not in ('saldo_inicial','conta_pagar','conta_receber','salario','retirada','entrada_caixa','saida_caixa') or typ is null
     or st not in ('aberto','confirmado') or v is null or v<=0 or v<>round(v,2)
     or coalesce(trim(d->>'descricao'),'')='' then raise exception 'Dados financeiros inválidos'; end if;
   perform pg_advisory_xact_lock(hashtext(lower(coalesce(nullif(d->>'favorecido',''),d->>'descricao'))));
   if exists(select 1 from public.financeiro_lancamentos where status<>'cancelado' and tipo=typ and valor=v
      and ((nullif(d->>'documento','') is not null and documento=d->>'documento')
        or lower(trim(coalesce(favorecido,descricao)))=lower(trim(coalesce(nullif(d->>'favorecido',''),d->>'descricao'))))) then
      raise exception 'Possível duplicidade. Consulte o lançamento existente antes de criar outro.';
   end if;
   insert into public.financeiro_lancamentos(tipo,descricao,favorecido,documento,vencimento,valor,status,data_movimento,conta_bancaria,forma_pagamento,observacao,origem,criado_por,idempotency_key)
   values(typ,left(d->>'descricao',300),nullif(d->>'favorecido',''),nullif(d->>'documento',''),nullif(d->>'vencimento','')::date,v,st,
     coalesce(nullif(d->>'data','')::date,(now() at time zone 'America/Sao_Paulo')::date),nullif(d->>'banco',''),
     nullif(d->>'forma',''),nullif(d->>'detalhes',''),'Agente Arthur',auth.uid(),a.id)
   returning * into f;
   result:=jsonb_build_object('tabela','financeiro_lancamentos','id',f.id);
 elsif a.acao='baixar_financeiro' then
   existing_id:=(d->>'registro_id')::bigint;
   select * into f from public.financeiro_lancamentos where id=existing_id for update;
   if not found then raise exception 'Lançamento não encontrado'; end if;
   if f.atualizado_em is distinct from (d->>'versao')::timestamptz then raise exception 'Título alterado. Prepare uma nova proposta.'; end if;
   if f.status not in ('aberto','confirmado') then raise exception 'Lançamento já baixado ou cancelado'; end if;
   if f.tipo not in ('conta_pagar','conta_receber','salario','retirada') then raise exception 'Tipo não permite baixa'; end if;
   if coalesce(d->>'valor','')='' or (d->>'valor')::numeric<>f.valor then raise exception 'Baixa parcial exige conferência manual'; end if;
   if coalesce(d->>'data','')='' or coalesce(d->>'banco','')='' then raise exception 'Informe data e conta de movimentação'; end if;
   st:=case when f.tipo='conta_receber' then 'recebido' else 'pago' end;
   update public.financeiro_lancamentos set status=st,data_movimento=(d->>'data')::date,conta_bancaria=d->>'banco'
    where id=existing_id returning * into f;
   result:=jsonb_build_object('tabela','financeiro_lancamentos','id',f.id);
 elsif a.acao in ('registrar_setor','atualizar_setor') then
   if coalesce(d->>'setor','') not in ('producao','logistica','compras','comercial','auditoria','arte')
      or coalesce(trim(d->>'referencia'),'')='' or coalesce(trim(d->>'descricao'),'')='' then raise exception 'Informe setor, referência e descrição'; end if;
   if a.acao='registrar_setor' then
    insert into public.arthur_registros_operacionais(setor,referencia,descricao,status,data_referencia,detalhes,criado_por)
     values(d->>'setor',left(d->>'referencia',200),left(d->>'descricao',500),nullif(d->>'status',''),
       nullif(d->>'data','')::date,nullif(d->>'detalhes',''),auth.uid()) returning id into rid;
   else
    rid:=(d->>'registro_id')::uuid;
    update public.arthur_registros_operacionais set referencia=left(d->>'referencia',200),descricao=left(d->>'descricao',500),
     status=nullif(d->>'status',''),data_referencia=nullif(d->>'data','')::date,detalhes=nullif(d->>'detalhes',''),atualizado_em=now()
     where id=rid and setor=d->>'setor' and atualizado_em=(d->>'versao')::timestamptz;
    if not found then raise exception 'Registro alterado ou não encontrado. Prepare uma nova proposta.'; end if;
   end if;
   result:=jsonb_build_object('tabela','arthur_registros_operacionais','id',rid);
 end if;
 update public.arthur_acoes_pendentes set status='confirmada',resultado=result,concluido_em=now() where id=p_id;
 return jsonb_build_object('status','confirmada','resultado',result);
end; $$;
revoke all on function public.arthur_decidir_acao(uuid,boolean) from public;
grant execute on function public.arthur_decidir_acao(uuid,boolean) to authenticated;
commit;
