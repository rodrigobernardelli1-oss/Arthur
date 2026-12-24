begin;
alter table public.financeiro_lancamentos
  add column if not exists valor_original numeric,
  add column if not exists titulo_origem_id bigint references public.financeiro_lancamentos(id);
create table if not exists public.arthur_baixas_financeiro (
  id uuid primary key default gen_random_uuid(),
  titulo_id bigint not null references public.financeiro_lancamentos(id),
  movimento_id bigint not null references public.financeiro_lancamentos(id),
  proposta_id uuid not null unique references public.arthur_acoes_pendentes(id),
  chave text not null,
  valor numeric not null check (valor>0 and valor=round(valor,2)),
  data_pagamento date not null,
  banco text,
  usuario_id uuid not null references auth.users(id),
  criado_em timestamptz not null default now(),
  unique(titulo_id,chave)
);
alter table public.arthur_baixas_financeiro enable row level security;
revoke all on public.arthur_baixas_financeiro from anon, authenticated;
grant select on public.arthur_baixas_financeiro to authenticated;
drop policy if exists arthur_baixas_leitura on public.arthur_baixas_financeiro;
create policy arthur_baixas_leitura on public.arthur_baixas_financeiro for select to authenticated
  using (usuario_id=auth.uid());

-- A parcela paga vira um movimento ligado ao título. O título original conserva
-- o valor original e passa a representar o saldo em aberto nos relatórios existentes.
create or replace function public.arthur_confirmar_baixa_v2(p_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 a public.arthur_acoes_pendentes%rowtype;
 f public.financeiro_lancamentos%rowtype;
 m public.financeiro_lancamentos%rowtype;
 b public.arthur_baixas_financeiro%rowtype;
 d jsonb; v numeric; dt date; bank text; k text; result jsonb; chat uuid; msg text;
begin
 if auth.uid() is null then raise exception 'Sessão inválida'; end if;
 select * into a from public.arthur_acoes_pendentes where id=p_id and usuario_id=auth.uid() for update;
 if not found or a.acao<>'baixar_financeiro' then raise exception 'Proposta de baixa não encontrada'; end if;
 if a.status='confirmada' then
   return jsonb_build_object('status','confirmada','resultado',a.resultado);
 end if;
 if a.status<>'pendente' then raise exception 'Proposta indisponível'; end if;
 d:=a.dados;
 if coalesce(d->>'registro_id','') !~ '^[0-9]+$' then raise exception 'Título inválido'; end if;
 select * into f from public.financeiro_lancamentos where id=(d->>'registro_id')::bigint for update;
 if not found or f.titulo_origem_id is not null then raise exception 'Título principal não encontrado'; end if;
 if coalesce(d->>'valor','') !~ '^[0-9]+(\.[0-9]{1,2})?$' then raise exception 'Valor inválido'; end if;
 v:=(d->>'valor')::numeric;
 dt:=nullif(d->>'data','')::date;
 bank:=nullif(d->>'banco','');
 if dt is null or dt>(now() at time zone 'America/Sao_Paulo')::date or v<=0 then
   raise exception 'Data ou valor da baixa inválido';
 end if;
 k:=case when nullif(trim(d->>'transacao_id'),'') is not null
   then 'tx:'||lower(trim(d->>'transacao_id'))
   else 'dados:'||dt::text||':'||to_char(v,'FM999999999999999990.00')||':'||lower(coalesce(trim(bank),'')) end;
 select * into b from public.arthur_baixas_financeiro where titulo_id=f.id and chave=k;
 if found then
   result:=jsonb_build_object('tabela','financeiro_lancamentos','id',b.movimento_id,
     'titulo_id',f.id,'baixa_concluida',true,'reutilizada',true,'saldo',case when f.status in ('pago','recebido') then 0 else f.valor end);
   update public.arthur_acoes_pendentes set status='confirmada',resultado=result,concluido_em=now() where id=p_id;
   return jsonb_build_object('status','confirmada','resultado',result,'mensagem','✅ Baixa já registrada. Nenhuma duplicidade criada.');
 end if;
 if f.status not in ('aberto','confirmado') or f.tipo not in ('conta_pagar','conta_receber','salario','retirada')
    or f.atualizado_em is distinct from (d->>'versao')::timestamptz then
   raise exception 'Título alterado ou já liquidado. Prepare nova proposta.';
 end if;
 if v>f.valor or (v<f.valor and coalesce(d->>'parcial','false')<>'true') then
   raise exception 'Valor da baixa diverge do saldo. Confirme a baixa parcial.';
 end if;
 if v=f.valor then
   -- Mantém as validações e a gravação integral já existentes.
   result:=public.arthur_confirmar_pagamento(p_id);
   select * into f from public.financeiro_lancamentos where id=f.id;
   insert into public.arthur_baixas_financeiro(titulo_id,movimento_id,proposta_id,chave,valor,data_pagamento,banco,usuario_id)
   values(f.id,f.id,p_id,k,v,dt,bank,auth.uid());
   return result;
 end if;
 insert into public.financeiro_lancamentos(tipo,descricao,categoria,favorecido,documento,competencia,vencimento,
   data_movimento,valor,status,forma_pagamento,conta_bancaria,observacao,origem,idempotency_key,criado_por,titulo_origem_id)
 values(f.tipo,f.descricao,f.categoria,f.favorecido,f.documento,f.competencia,f.vencimento,dt,v,
   case when f.tipo='conta_receber' then 'recebido' else 'pago' end,
   coalesce(nullif(d->>'forma',''),f.forma_pagamento),coalesce(bank,f.conta_bancaria),f.observacao,
   'Arthur · baixa parcial',p_id,auth.uid(),f.id) returning * into m;
 update public.financeiro_lancamentos set valor_original=coalesce(valor_original,valor),valor=valor-v
   where id=f.id returning * into f;
 insert into public.arthur_baixas_financeiro(titulo_id,movimento_id,proposta_id,chave,valor,data_pagamento,banco,usuario_id)
 values(f.id,m.id,p_id,k,v,dt,bank,auth.uid());
 result:=jsonb_build_object('tabela','financeiro_lancamentos','id',m.id,'titulo_id',f.id,
   'baixa_concluida',true,'parcial',true,'valor_pago',v,'saldo',f.valor);
 update public.arthur_acoes_pendentes set status='confirmada',resultado=result,concluido_em=now() where id=p_id;
 msg:='✅ Baixa parcial · '||coalesce(nullif(f.favorecido,''),f.descricao)||
   ' · Pago R$ '||replace(v::text,'.',',')||' · '||to_char(dt,'DD/MM/YYYY')||
   ' · Saldo R$ '||replace(f.valor::text,'.',',')||'.';
 select conversa_id into chat from public.arthur_mensagens
   where usuario_id=auth.uid() and request_id=a.request_id and papel='assistant' limit 1;
 if chat is not null then
   insert into public.arthur_mensagens(conversa_id,usuario_id,request_id,papel,conteudo,anexo)
   values(chat,auth.uid(),'acao:'||a.id,'assistant',msg,jsonb_build_object('pagamento_confirmado',true,'financeiro_id',m.id))
   on conflict (request_id,papel) do nothing;
 end if;
 -- Releitura do título e do movimento na mesma transação.
 if not exists(select 1 from public.financeiro_lancamentos where id=f.id and valor=f.valor)
    or not exists(select 1 from public.financeiro_lancamentos where id=m.id and valor=v) then
   raise exception 'Não foi possível conferir a baixa';
 end if;
 return jsonb_build_object('status','confirmada','resultado',result,'mensagem',msg,'request_id','acao:'||a.id);
end;
$$;
revoke all on function public.arthur_confirmar_baixa_v2(uuid) from public,anon;
grant execute on function public.arthur_confirmar_baixa_v2(uuid) to authenticated;
create table if not exists public.arthur_diagnosticos_financeiros (
 usuario_id uuid primary key references auth.users(id) on delete cascade,
 provedor_prioritario text not null check(provedor_prioritario in ('openai','gemini')),
 resultado jsonb not null, atualizado_em timestamptz not null default now()
);
alter table public.arthur_diagnosticos_financeiros enable row level security;
revoke all on public.arthur_diagnosticos_financeiros from anon,authenticated;
grant select,insert,update on public.arthur_diagnosticos_financeiros to authenticated;
drop policy if exists arthur_diagnostico_proprio on public.arthur_diagnosticos_financeiros;
create policy arthur_diagnostico_proprio on public.arthur_diagnosticos_financeiros
 for all to authenticated using(usuario_id=auth.uid()) with check(usuario_id=auth.uid());
commit;
