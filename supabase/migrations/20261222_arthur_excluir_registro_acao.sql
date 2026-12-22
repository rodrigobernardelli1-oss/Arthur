-- Remoção auditada de registros criados pelo agente.
-- Baixas e atualizações de registros anteriores exigem correção no módulo de origem.
begin;
create or replace function public.arthur_excluir_registro_acao(p_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare a public.arthur_acoes_pendentes%rowtype; f public.financeiro_lancamentos%rowtype;
 r public.arthur_registros_operacionais%rowtype;
begin
 if auth.uid() is null then raise exception 'Sessão inválida'; end if;
 select * into a from public.arthur_acoes_pendentes
  where id=p_id and usuario_id=auth.uid() for update;
 if not found or a.status<>'confirmada' then raise exception 'Registro confirmado não encontrado'; end if;
 if a.resultado ? 'excluido_em' then return a.resultado; end if;
 if a.acao='criar_financeiro' then
  select * into f from public.financeiro_lancamentos
   where id=(a.resultado->>'id')::bigint and idempotency_key::text=a.id::text for update;
  if not found then raise exception 'Lançamento original não encontrado'; end if;
  if f.status not in ('aberto','confirmado') or f.atualizado_em> a.concluido_em then
   raise exception 'O lançamento já foi movimentado ou alterado. Corrija no financeiro.';
  end if;
  update public.financeiro_lancamentos set status='cancelado' where id=f.id;
 elsif a.acao='registrar_setor' then
  select * into r from public.arthur_registros_operacionais
   where id=(a.resultado->>'id')::uuid and criado_por=auth.uid() for update;
  if not found then raise exception 'Registro operacional original não encontrado'; end if;
  if r.atualizado_em> a.concluido_em then raise exception 'O registro já foi alterado. Confira no setor.'; end if;
  delete from public.arthur_registros_operacionais where id=r.id;
 else
  raise exception 'Esta ação alterou um registro existente. Corrija no módulo de origem.';
 end if;
 update public.arthur_acoes_pendentes
  set resultado=coalesce(resultado,'{}'::jsonb)||jsonb_build_object('excluido_em',now())
  where id=p_id returning resultado into a.resultado;
 return a.resultado;
end; $$;
revoke all on function public.arthur_excluir_registro_acao(uuid) from public;
grant execute on function public.arthur_excluir_registro_acao(uuid) to authenticated;
commit;
