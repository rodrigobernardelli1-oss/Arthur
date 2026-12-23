-- Confirmação financeira e memória compartilhada de pagamentos.
begin;

create or replace function public.arthur_texto_pagamento(f public.financeiro_lancamentos)
returns text language sql stable set search_path=pg_catalog,public as $$
 select concat_ws(' · ',
   'Lançamento financeiro #'||(f).id, coalesce(nullif((f).favorecido,''),(f).descricao),
   (f).descricao, case when (f).documento is not null then 'Documento '||(f).documento end,
   case when (f).vencimento is not null then 'Vencimento '||to_char((f).vencimento,'DD/MM/YYYY') end,
   'R$ '||replace((f).valor::text,'.',','),
   case when (f).status='recebido' then 'Recebido em ' else 'Pago em ' end||to_char((f).data_movimento,'DD/MM/YYYY'),
   case when (f).conta_bancaria is not null then 'Conta '||(f).conta_bancaria end,
   'Situação confirmada no financeiro. Consulte este ID antes de alterar a situação.'
 );
$$;

create or replace function public.arthur_sincronizar_memoria_pagamento()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if new.status in ('pago','recebido') and new.tipo in ('conta_pagar','conta_receber','salario','retirada','entrada_caixa','saida_caixa') then
   insert into public.arthur_memorias(categoria,chave,conteudo,fonte,ativo)
   values ('pagamento_confirmado','financeiro:pagamento:'||new.id,public.arthur_texto_pagamento(new),
     'financeiro_lancamentos #'||new.id,true)
   on conflict (categoria,chave) do update set conteudo=excluded.conteudo,
     fonte=excluded.fonte,ativo=true,atualizado_em=now();
 elsif tg_op='UPDATE' then
   if old.status in ('pago','recebido') then
     update public.arthur_memorias set ativo=false,atualizado_em=now()
       where categoria='pagamento_confirmado' and chave='financeiro:pagamento:'||new.id;
   end if;
 end if;
 return new;
end;
$$;
drop trigger if exists trg_arthur_memoria_pagamento on public.financeiro_lancamentos;
create trigger trg_arthur_memoria_pagamento after insert or update on public.financeiro_lancamentos
 for each row execute function public.arthur_sincronizar_memoria_pagamento();

-- Confirmação e baixa na mesma transação. Propostas antigas já confirmadas
-- podem concluir a baixa do título criado, sem criar outro título.
create or replace function public.arthur_confirmar_pagamento(p_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare a public.arthur_acoes_pendentes%rowtype;
 f public.financeiro_lancamentos%rowtype;
 decision jsonb; result jsonb; payment jsonb; target bigint; dt date; bank text;
 chat uuid; msg text;
begin
 if auth.uid() is null then raise exception 'Sessão inválida'; end if;
 select * into a from public.arthur_acoes_pendentes where id=p_id and usuario_id=auth.uid() for update;
 if not found then raise exception 'Proposta não encontrada'; end if;
 if a.acao<>'baixar_financeiro' and not (a.acao='criar_financeiro' and a.dados ? 'baixa_documentada') then
   raise exception 'Proposta não é uma baixa';
 end if;
 if a.status='cancelada' then raise exception 'Proposta cancelada'; end if;
 if a.acao='criar_financeiro' then
   payment:=a.dados->'baixa_documentada';
   if nullif(payment->>'data','') is null or (payment->>'data')::date > (now() at time zone 'America/Sao_Paulo')::date then
     raise exception 'Data de pagamento inválida';
   end if;
 end if;
 decision:=public.arthur_decidir_acao(p_id,true);
 if decision->>'status'<>'confirmada' then raise exception 'Não foi possível confirmar a proposta'; end if;
 result:=decision->'resultado';
 target:=(result->>'id')::bigint;
 if target is null then raise exception 'Título não identificado'; end if;
 select * into f from public.financeiro_lancamentos where id=target for update;
 if not found then raise exception 'Título não encontrado'; end if;
 if a.acao='criar_financeiro' then
   if f.tipo not in ('conta_pagar','salario','retirada') or f.valor<>(a.dados->>'valor')::numeric then
     raise exception 'Título incompatível com a baixa';
   end if;
   dt:=(payment->>'data')::date;
   bank:=nullif(payment->>'banco','');
   if f.status in ('aberto','confirmado') then
     update public.financeiro_lancamentos set status='pago',data_movimento=dt,
       conta_bancaria=coalesce(bank,conta_bancaria) where id=target returning * into f;
   elsif f.status<>'pago' or f.data_movimento is distinct from dt then
     raise exception 'O título mudou. Confira a baixa existente.';
   end if;
 end if;
 if f.status not in ('pago','recebido') then raise exception 'Baixa ainda não confirmada'; end if;
 -- Reaplica a sincronização também para confirmações anteriores à migração.
 insert into public.arthur_memorias(categoria,chave,conteudo,fonte,ativo)
 values ('pagamento_confirmado','financeiro:pagamento:'||f.id,public.arthur_texto_pagamento(f),
   'financeiro_lancamentos #'||f.id,true)
 on conflict (categoria,chave) do update set conteudo=excluded.conteudo,
   fonte=excluded.fonte,ativo=true,atualizado_em=now();
 update public.arthur_acoes_pendentes set resultado=result||jsonb_build_object('baixa_concluida',true) where id=a.id;
 msg:='✅ '||case when f.status='recebido' then 'Recebido' else 'Pagamento confirmado' end||
   ' · '||coalesce(nullif(f.favorecido,''),f.descricao)||' · R$ '||replace(f.valor::text,'.',',')||
   case when f.documento is not null then ' · Doc. '||f.documento else '' end||
   case when f.vencimento is not null then ' · Vencimento '||to_char(f.vencimento,'DD/MM/YYYY') else '' end||
   ' · '||to_char(f.data_movimento,'DD/MM/YYYY')||
   case when f.conta_bancaria is not null then ' · '||f.conta_bancaria else '' end||'.';
 select conversa_id into chat from public.arthur_mensagens
 where usuario_id=auth.uid() and request_id=a.request_id and papel='assistant' limit 1;
 if chat is not null then
   insert into public.arthur_mensagens(conversa_id,usuario_id,request_id,papel,conteudo,anexo)
   values(chat,auth.uid(),'acao:'||a.id,'assistant',msg,
     jsonb_build_object('pagamento_confirmado',true,'financeiro_id',f.id))
   on conflict (request_id,papel) do nothing;
 end if;
 return jsonb_build_object('status','confirmada','resultado',result||jsonb_build_object('baixa_concluida',true),
   'mensagem',msg,'request_id','acao:'||a.id);
end;
$$;
revoke all on function public.arthur_confirmar_pagamento(uuid) from public;
grant execute on function public.arthur_confirmar_pagamento(uuid) to authenticated;
-- Consolida também as baixas já existentes, sem alterar os títulos.
insert into public.arthur_memorias(categoria,chave,conteudo,fonte,ativo)
select 'pagamento_confirmado','financeiro:pagamento:'||f.id,public.arthur_texto_pagamento(f),
 'financeiro_lancamentos #'||f.id,true
from public.financeiro_lancamentos f
where f.status in ('pago','recebido') and f.tipo in ('conta_pagar','conta_receber','salario','retirada','entrada_caixa','saida_caixa')
on conflict (categoria,chave) do update set conteudo=excluded.conteudo,fonte=excluded.fonte,ativo=true,atualizado_em=now()
where arthur_memorias.conteudo is distinct from excluded.conteudo or not arthur_memorias.ativo;
commit;
