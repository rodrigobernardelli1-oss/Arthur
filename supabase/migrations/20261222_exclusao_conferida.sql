begin;
create or replace function public.arthur_excluir_registro(p_area text,p_id text,p_versao timestamptz)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare f public.financeiro_lancamentos%rowtype; r public.arthur_registros_operacionais%rowtype;
begin
 if auth.uid() is null then raise exception 'Sessão inválida'; end if;
 if p_area='financeiro' then
  select * into f from public.financeiro_lancamentos where id=p_id::bigint for update;
  if not found or f.atualizado_em is distinct from p_versao then raise exception 'Registro alterado ou não encontrado'; end if;
  if f.status not in ('aberto','confirmado') then raise exception 'Título já baixado ou cancelado'; end if;
  update public.financeiro_lancamentos set status='cancelado',observacao=concat_ws(E'\n',observacao,'Cancelado pelo agente mediante confirmação de '||auth.uid()::text) where id=f.id;
 else
  if p_area not in ('producao','logistica','compras','comercial','auditoria','arte') then raise exception 'Setor inválido'; end if;
  select * into r from public.arthur_registros_operacionais where id=p_id::uuid and setor=p_area for update;
  if not found or r.atualizado_em is distinct from p_versao then raise exception 'Registro alterado ou não encontrado'; end if;
  delete from public.arthur_registros_operacionais where id=r.id;
 end if;
 return jsonb_build_object('status','excluido','id',p_id);
end; $$;
revoke all on function public.arthur_excluir_registro(text,text,timestamptz) from public;
grant execute on function public.arthur_excluir_registro(text,text,timestamptz) to authenticated;
commit;
