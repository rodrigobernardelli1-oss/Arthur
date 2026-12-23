-- Confirmação de exclusões pelo chat. Lançamentos liquidados permanecem preservados.
begin;
alter table public.arthur_acoes_pendentes drop constraint if exists arthur_acoes_pendentes_acao_check;
alter table public.arthur_acoes_pendentes add constraint arthur_acoes_pendentes_acao_check
 check (acao in ('criar_financeiro','baixar_financeiro','registrar_setor','atualizar_setor','excluir_financeiro','excluir_setor'));

create or replace function public.arthur_decidir_exclusao(p_id uuid,p_confirmar boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare a public.arthur_acoes_pendentes%rowtype; f public.financeiro_lancamentos%rowtype;
 s public.arthur_registros_operacionais%rowtype; result jsonb;
begin
 if auth.uid() is null or p_confirmar is null then raise exception 'Sessão ou confirmação inválida'; end if;
 select * into a from public.arthur_acoes_pendentes where id=p_id and usuario_id=auth.uid() for update;
 if not found then raise exception 'Proposta não encontrada'; end if;
 if a.acao not in ('excluir_financeiro','excluir_setor') then raise exception 'Tipo de proposta inválido'; end if;
 if a.status<>'pendente' then return jsonb_build_object('status',a.status,'resultado',a.resultado); end if;
 if not p_confirmar then
  update public.arthur_acoes_pendentes set status='cancelada',concluido_em=now() where id=p_id;
  return jsonb_build_object('status','cancelada');
 end if;
 if a.acao='excluir_financeiro' then
  select * into f from public.financeiro_lancamentos where id=(a.dados->>'registro_id')::bigint for update;
  if not found then raise exception 'Lançamento não encontrado'; end if;
  if f.status not in ('aberto','confirmado') or f.atualizado_em is distinct from (a.dados->>'versao')::timestamptz
   then raise exception 'Lançamento alterado ou liquidado. Confira novamente.'; end if;
  update public.financeiro_lancamentos set status='cancelado' where id=f.id;
  result:=jsonb_build_object('tabela','financeiro_lancamentos','id',f.id,'excluido_em',now(),'cancelado',true);
 else
  select * into s from public.arthur_registros_operacionais
   where id=(a.dados->>'registro_id')::uuid and setor=a.dados->>'setor' for update;
  if not found then raise exception 'Registro não encontrado'; end if;
  if s.atualizado_em is distinct from (a.dados->>'versao')::timestamptz
   then raise exception 'Registro alterado. Confira novamente.'; end if;
  delete from public.arthur_registros_operacionais where id=s.id;
  result:=jsonb_build_object('tabela','arthur_registros_operacionais','id',s.id,'excluido_em',now());
 end if;
 update public.arthur_acoes_pendentes set status='confirmada',resultado=result,concluido_em=now() where id=p_id;
 return jsonb_build_object('status','confirmada','resultado',result);
end; $$;
revoke all on function public.arthur_decidir_exclusao(uuid,boolean) from public;
grant execute on function public.arthur_decidir_exclusao(uuid,boolean) to authenticated;

-- Encaminha também chamadas feitas por versões anteriores da interface.
do $$ begin
 if to_regprocedure('public.arthur_decidir_acao_base(uuid,boolean)') is null then
  alter function public.arthur_decidir_acao(uuid,boolean) rename to arthur_decidir_acao_base;
 end if;
end $$;
revoke all on function public.arthur_decidir_acao_base(uuid,boolean) from public,authenticated;
create or replace function public.arthur_decidir_acao(p_id uuid,p_confirmar boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare kind text;
begin
 if auth.uid() is null then raise exception 'Sessão inválida'; end if;
 select acao into kind from public.arthur_acoes_pendentes where id=p_id and usuario_id=auth.uid();
 if not found then raise exception 'Proposta não encontrada'; end if;
 if kind in ('excluir_financeiro','excluir_setor') then
  return public.arthur_decidir_exclusao(p_id,p_confirmar);
 end if;
 return public.arthur_decidir_acao_base(p_id,p_confirmar);
end; $$;
revoke all on function public.arthur_decidir_acao(uuid,boolean) from public;
grant execute on function public.arthur_decidir_acao(uuid,boolean) to authenticated;
commit;
