-- Arthur 3.0 · Execute uma vez no SQL Editor do Supabase.
begin;
create table if not exists public.arthur_backup_config (
 id boolean primary key default true check(id),
 auditoria_iniciada_em timestamptz not null default now()
);
insert into public.arthur_backup_config(id) values (true) on conflict(id) do nothing;
alter table public.arthur_backup_config enable row level security;
revoke all on public.arthur_backup_config from anon, authenticated;
grant select on public.arthur_backup_config to authenticated;
drop policy if exists arthur_backup_config_leitura on public.arthur_backup_config;
create policy arthur_backup_config_leitura on public.arthur_backup_config for select to authenticated using (true);
create table if not exists public.arthur_backup_auditoria (
 id bigint generated always as identity primary key,
 empresa_id text not null default 'MEGA_SUL',
 usuario_id uuid,
 fonte text not null,
 operacao text not null,
 ocorrido_em timestamptz not null default clock_timestamp(),
 antes jsonb,
 depois jsonb
);
create index if not exists arthur_backup_auditoria_data on public.arthur_backup_auditoria(empresa_id, ocorrido_em, id);
alter table public.arthur_backup_auditoria enable row level security;
revoke all on public.arthur_backup_auditoria from anon, authenticated;
grant select on public.arthur_backup_auditoria to authenticated;
drop policy if exists arthur_backup_leitura on public.arthur_backup_auditoria;
create policy arthur_backup_leitura on public.arthur_backup_auditoria for select to authenticated
 using (empresa_id='MEGA_SUL' and (usuario_id is null or usuario_id=auth.uid()));

create or replace function public.arthur_backup_capturar() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 oldrow jsonb; newrow jsonb; rowdata jsonb; ownerid uuid; cols text[];
begin
 if TG_OP <> 'INSERT' then oldrow := to_jsonb(OLD); end if;
 if TG_OP <> 'DELETE' then newrow := to_jsonb(NEW); end if;
 rowdata := coalesce(newrow,oldrow);
 if rowdata ? 'empresa_id' and rowdata->>'empresa_id' is distinct from 'MEGA_SUL' then
  return null;
 end if;
 if TG_ARGV[2] <> '' then
  if nullif(rowdata->>TG_ARGV[2],'') is null then return null; end if;
  ownerid := (rowdata->>TG_ARGV[2])::uuid;
 end if;
 cols := string_to_array(TG_ARGV[1],',');
 if oldrow is not null then select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) into oldrow from jsonb_each(oldrow) where key=any(cols); end if;
 if newrow is not null then select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) into newrow from jsonb_each(newrow) where key=any(cols); end if;
 insert into public.arthur_backup_auditoria(empresa_id,usuario_id,fonte,operacao,antes,depois)
 values ('MEGA_SUL',ownerid,TG_ARGV[0],TG_OP,oldrow,newrow);
 return null;
end $$;
revoke all on function public.arthur_backup_capturar() from public;
do $$
declare r record; kind "char";
begin
 for r in select * from (values
    ('conversas','arthur_conversas','id,titulo,pasta,atualizado_em,criado_em,created_at,updated_at','usuario_id'),
    ('registros_operacionais','arthur_registros_operacionais','id,setor,referencia,descricao,status,data_referencia,detalhes,atualizado_em,criado_em,created_at,updated_at',''),
    ('contas_receber','contas_receber_fotografias','id,data_base_fonte,vencimento,vencimento_data,documento,emissao,cliente,valor_numerico,atraso_dias,conta_bancaria,fonte_arquivo,criado_em,atualizado_em,created_at,updated_at',''),
    ('ordens_producao','os_producao','id,os_normalizada,cliente,descricao,posicao,previsao,previsao_data,valor_os_numerico,valor_aberto_numerico,qtd_producao,criado_em,atualizado_em,created_at,updated_at',''),
    ('compras_cordoes','compras_cordoes','id,os_normalizada,cliente,material,cor,quantidade,status,observacoes,fonte_arquivo,criado_em,atualizado_em,created_at,updated_at',''),
    ('contas_pagar','contas_pagar','id,fornecedor,documento,emissao,vencimento,valor,status,forma_pagamento,observacao,criado_em,atualizado_em,created_at,updated_at',''),
    ('retiradas','retiradas','id,data,valor,favorecido,autorizada_por_rodrigo,observacao,criado_em,atualizado_em,created_at,updated_at',''),
    ('financeiro_lancamentos','financeiro_lancamentos','id,tipo,descricao,categoria,favorecido,documento,competencia,vencimento,data_movimento,valor,status,forma_pagamento,conta_bancaria,observacao,origem,criado_em,atualizado_em,created_at,updated_at',''),
    ('saldo_caixa','v_arthur_saldo_caixa','conta_bancaria,saldo,atualizado_ate,criado_em,atualizado_em,created_at,updated_at',''),
    ('memorias','arthur_memorias','id,categoria,chave,conteudo,fonte,ativo,atualizado_em,criado_em,created_at,updated_at',''),
    ('conferencias_arte','arthur_conferencias_arte','id,cliente,referencia,ordem_servico,produto,arquivos,status,resultado,search_text,data_conferencia,criado_em,origem,atualizado_em,created_at,updated_at',''),
    ('historico_conversas','arthur_mensagens','id,conversa_id,request_id,papel,conteudo,anexo,criado_em,atualizado_em,created_at,updated_at','usuario_id'),
    ('base_conhecimento','arthur_base_conhecimento','id,titulo,modulo,arquivo_nome,conteudo,search_text,criado_em,atualizado_em,created_at,updated_at','')
,
    ('pre_lancamentos','arthur_acoes_pendentes','id,acao,dados,resumo,status,resultado,criado_em,atualizado_em,usuario_id','usuario_id'),
    ('modulos','arthur_modulos','id,empresa_id,nome,icone,criado_em,atualizado_em','')
 ) as t(fonte,tabela,colunas,usuario_coluna) loop
  select relkind into kind from pg_class where oid=to_regclass('public.'||r.tabela);
  if kind in ('r','p') then
   execute format('drop trigger if exists arthur_backup_captura on public.%I',r.tabela);
   execute format('create trigger arthur_backup_captura after insert or update or delete on public.%I for each row execute function public.arthur_backup_capturar(%L,%L,%L)',r.tabela,r.fonte,r.colunas,r.usuario_coluna);
  end if;
 end loop;
end $$;
commit;

