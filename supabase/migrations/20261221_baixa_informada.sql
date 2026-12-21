begin;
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
   if coalesce(d->>'data','')='' then raise exception 'Informe a data de movimentação'; end if;
   st:=case when f.tipo='conta_receber' then 'recebido' else 'pago' end;
   update public.financeiro_lancamentos set status=st,data_movimento=(d->>'data')::date,conta_bancaria=coalesce(nullif(d->>'banco',''),f.conta_bancaria)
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
