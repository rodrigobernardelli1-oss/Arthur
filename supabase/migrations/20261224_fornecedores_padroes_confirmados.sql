begin;

alter table public.arthur_acoes_pendentes drop constraint if exists arthur_acoes_pendentes_acao_check;
alter table public.arthur_acoes_pendentes add constraint arthur_acoes_pendentes_acao_check
 check (acao in ('criar_financeiro','baixar_financeiro','registrar_setor','atualizar_setor','excluir_financeiro','excluir_setor','salvar_padrao','salvar_fornecedor'));

create or replace function public.arthur_nome_fornecedor(p_nome text)
returns text language sql immutable set search_path=pg_catalog,public as $$
 select trim(regexp_replace(translate(lower(coalesce(p_nome,'')),
   'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'[^a-z0-9]+',' ','g'))
$$;

-- Mesmo perímetro autenticado dos cadastros financeiros da Mega Sul.
create table if not exists public.arthur_fornecedores (
 id uuid primary key default gen_random_uuid(),
 nome text not null check (length(trim(nome)) between 2 and 120),
 nome_normalizado text generated always as (public.arthur_nome_fornecedor(nome)) stored,
 razao_social text,
 cnpj text unique check (cnpj ~ '^[0-9]{14}$'),
 categoria text not null check (categoria in ('Papel','Combustível','Transportadora/Frete','Embalagem','Serviços','Outros')),
 criado_por uuid not null references auth.users(id),
 criado_em timestamptz not null default now()
);
create unique index if not exists arthur_fornecedor_sem_cnpj_nome
 on public.arthur_fornecedores(nome_normalizado) where cnpj is null;
create index if not exists arthur_fornecedor_nome on public.arthur_fornecedores(nome_normalizado);
alter table public.arthur_fornecedores enable row level security;
revoke all on public.arthur_fornecedores from anon,authenticated;
grant select on public.arthur_fornecedores to authenticated;
drop policy if exists arthur_fornecedores_leitura on public.arthur_fornecedores;
create policy arthur_fornecedores_leitura on public.arthur_fornecedores for select to authenticated using (true);

create table if not exists public.arthur_fornecedor_vinculos (
 proposta_id uuid primary key references public.arthur_acoes_pendentes(id),
 fornecedor_id uuid not null references public.arthur_fornecedores(id),
 usuario_id uuid not null references auth.users(id),
 request_id text not null,
 conversa_id uuid not null,
 anexos jsonb not null default '[]',
 criado_em timestamptz not null default now()
);
alter table public.arthur_fornecedor_vinculos enable row level security;
revoke all on public.arthur_fornecedor_vinculos from anon,authenticated;
grant select on public.arthur_fornecedor_vinculos to authenticated;
drop policy if exists arthur_fornecedor_vinculo_proprio on public.arthur_fornecedor_vinculos;
create policy arthur_fornecedor_vinculo_proprio on public.arthur_fornecedor_vinculos
 for select to authenticated using (usuario_id=auth.uid());

create table if not exists public.arthur_fornecedor_titulos (
 titulo_id bigint primary key references public.financeiro_lancamentos(id),
 fornecedor_id uuid not null references public.arthur_fornecedores(id),
 proposta_id uuid not null references public.arthur_acoes_pendentes(id)
);
create index if not exists arthur_fornecedor_titulos_fornecedor on public.arthur_fornecedor_titulos(fornecedor_id);
alter table public.arthur_fornecedor_titulos enable row level security;
revoke all on public.arthur_fornecedor_titulos from anon,authenticated;
grant select on public.arthur_fornecedor_titulos to authenticated;
drop policy if exists arthur_fornecedor_titulos_leitura on public.arthur_fornecedor_titulos;
create policy arthur_fornecedor_titulos_leitura on public.arthur_fornecedor_titulos
 for select to authenticated using (exists(select 1 from public.financeiro_lancamentos f where f.id=titulo_id));

create or replace function public.arthur_buscar_fornecedor(p_nome text,p_cnpj text)
returns setof public.arthur_fornecedores language sql stable set search_path=pg_catalog,public as $$
 select f.* from public.arthur_fornecedores f
 where (nullif(p_cnpj,'') is not null and f.cnpj=p_cnpj)
    or (length(public.arthur_nome_fornecedor(p_nome))>=2 and
         public.arthur_nome_fornecedor(p_nome) in (f.nome_normalizado,public.arthur_nome_fornecedor(f.razao_social)))
 order by (nullif(p_cnpj,'') is not null and f.cnpj=p_cnpj) desc nulls last,f.nome,f.id limit 12
$$;

create or replace function public.arthur_extrato_fornecedor(p_id uuid)
returns jsonb language sql stable set search_path=pg_catalog,public as $$
 select jsonb_build_object('vinculados',coalesce((
   select jsonb_agg(jsonb_build_object('descricao',f.descricao,'documento',f.documento,'vencimento',f.vencimento,
    'data_movimento',f.data_movimento,'valor',f.valor,'status',f.status,'titulo_origem_id',f.titulo_origem_id)
   order by f.data_movimento,f.vencimento,f.id)
   from public.arthur_fornecedor_titulos v
   join public.financeiro_lancamentos f on v.titulo_id=coalesce(f.titulo_origem_id,f.id)
   where v.fornecedor_id=p_id and f.tipo in ('conta_pagar','saida_caixa') and f.status<>'cancelado'
 ),'[]'::jsonb),'legados',coalesce((
   select jsonb_agg(f.id order by f.id) from public.financeiro_lancamentos f
   where f.status<>'cancelado' and f.tipo in ('conta_pagar','saida_caixa') and f.titulo_origem_id is null
    and public.arthur_nome_fornecedor(f.favorecido) in (s.nome_normalizado,public.arthur_nome_fornecedor(s.razao_social))
    and nullif(trim(f.favorecido),'') is not null
    and not exists(select 1 from public.arthur_fornecedor_titulos v where v.titulo_id=f.id)
 ),'[]'::jsonb))
 from public.arthur_fornecedores s where s.id=p_id
$$;

create or replace function public.arthur_vincular_titulo_fornecedor(p_proposta uuid,p_fornecedor uuid,p_titulo bigint)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare f public.financeiro_lancamentos%rowtype;
 s public.arthur_fornecedores%rowtype;
begin
 select * into f from public.financeiro_lancamentos where id=p_titulo;
 if not found or f.tipo not in ('conta_pagar','saida_caixa') or f.status='cancelado' then return; end if;
 if f.titulo_origem_id is not null then
  select * into f from public.financeiro_lancamentos where id=f.titulo_origem_id;
 end if;
 select * into s from public.arthur_fornecedores where id=p_fornecedor;
 if not found or nullif(trim(f.favorecido),'') is null or
   public.arthur_nome_fornecedor(f.favorecido) not in(s.nome_normalizado,public.arthur_nome_fornecedor(s.razao_social)) then return; end if;
 insert into public.arthur_fornecedor_titulos(titulo_id,fornecedor_id,proposta_id)
 values(f.id,s.id,p_proposta) on conflict (titulo_id) do nothing;
end
$$;

create or replace function public.arthur_vincular_fornecedor_da_acao()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v record; titulo bigint;
begin
 if new.status<>'confirmada' or new.acao not in ('criar_financeiro','baixar_financeiro') then return new; end if;
 if coalesce(new.resultado->>'titulo_id',new.resultado->>'id','') !~ '^[0-9]+$' then return new; end if;
 titulo:=coalesce(new.resultado->>'titulo_id',new.resultado->>'id')::bigint;
 for v in select * from public.arthur_fornecedor_vinculos where usuario_id=new.usuario_id and request_id=new.request_id loop
   perform public.arthur_vincular_titulo_fornecedor(v.proposta_id,v.fornecedor_id,titulo);
 end loop;
 return new;
end
$$;
drop trigger if exists arthur_vincular_fornecedor_financeiro on public.arthur_acoes_pendentes;
create trigger arthur_vincular_fornecedor_financeiro after update of status,resultado on public.arthur_acoes_pendentes
 for each row execute function public.arthur_vincular_fornecedor_da_acao();

create or replace function public.arthur_confirmar_cadastro(p_id uuid,p_confirmar boolean,p_edicao jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 a public.arthur_acoes_pendentes%rowtype; s public.arthur_fornecedores%rowtype;
 c public.arthur_conversas%rowtype; d jsonb; result jsonb; v record;
 nome text; cnpj text; razao text; categoria_editada text; escopo text; novo_conteudo text; cadastro text;
begin
 if auth.uid() is null or p_confirmar is null then raise exception 'Sessão ou confirmação inválida'; end if;
 select * into a from public.arthur_acoes_pendentes where id=p_id and usuario_id=auth.uid() for update;
 if not found or a.acao not in ('salvar_padrao','salvar_fornecedor') then raise exception 'Proposta indisponível'; end if;
 if a.status<>'pendente' then return jsonb_build_object('status',a.status,'resultado',a.resultado); end if;
 if not p_confirmar then
  update public.arthur_acoes_pendentes set status='cancelada',concluido_em=now() where id=p_id;
  return jsonb_build_object('status','cancelada');
 end if;
 select cc.* into c from public.arthur_mensagens m join public.arthur_conversas cc on cc.id=m.conversa_id
  where m.request_id=a.request_id and m.papel='assistant' and m.usuario_id=auth.uid() and cc.usuario_id=auth.uid();
 if not found then raise exception 'A proposta precisa estar vinculada à sua conversa'; end if;
 d:=a.dados;
 if a.acao='salvar_padrao' then
  escopo:=d->>'escopo'; novo_conteudo:=trim(d->>'conteudo');
  if escopo is null or length(escopo)>120 or coalesce(length(novo_conteudo),0) not between 12 and 50000 or
     (escopo not in ('geral','chat:'||c.id::text,c.pasta) and not exists(
       select 1 from public.arthur_conversas x where x.usuario_id=auth.uid() and x.pasta=escopo)) then
   raise exception 'Escopo ou conteúdo do padrão inválido';
  end if;
  insert into public.arthur_memorias(categoria,chave,conteudo,fonte,ativo)
  values ('padrao_aprovado','atual:'||escopo,novo_conteudo,'Padrão confirmado na conversa',true),
         ('padrao_aprovado','versao:'||escopo||':'||md5(novo_conteudo),novo_conteudo,'Padrão confirmado na conversa',true)
  on conflict(categoria,chave) do update set conteudo=excluded.conteudo,fonte=excluded.fonte,ativo=true,atualizado_em=now();
  select jsonb_build_object('tabela','arthur_memorias','id',m.id,'escopo',escopo) into result
   from public.arthur_memorias m where m.categoria='padrao_aprovado' and m.chave='atual:'||escopo and m.conteudo=novo_conteudo;
 else
  cadastro:=nullif(d->>'fornecedor_id','');
  if cadastro is not null then
   select * into s from public.arthur_fornecedores where id=cadastro::uuid;
   if not found then raise exception 'Fornecedor não encontrado'; end if;
  else
   nome:=trim(coalesce(p_edicao->>'nome',d->>'nome',''));
   cnpj:=nullif(regexp_replace(coalesce(p_edicao->>'cnpj',d->>'cnpj',''),'[./ -]','','g'),'');
   razao:=nullif(trim(coalesce(p_edicao->>'razao_social',d->>'razao_social','')),'');
   categoria_editada:=coalesce(p_edicao->>'categoria',d->>'categoria');
   if length(public.arthur_nome_fornecedor(nome))<2 or length(nome)>120 or length(razao)>160 or
      cnpj is not null and cnpj !~ '^[0-9]{14}$' or categoria_editada is null or
      categoria_editada not in ('Papel','Combustível','Transportadora/Frete','Embalagem','Serviços','Outros') then
    raise exception 'Confira o nome, a categoria e o CNPJ do fornecedor';
   end if;
   -- Serializa a conferência de nome/CNPJ e a inserção, inclusive em propostas de chats diferentes.
   perform pg_advisory_xact_lock(hashtext('arthur_fornecedor_mega_sul'));
   if exists(select 1 from public.arthur_buscar_fornecedor(nome,cnpj)) or
      (razao is not null and exists(select 1 from public.arthur_buscar_fornecedor(razao,cnpj))) then
     raise exception 'Já existe um fornecedor compatível. Consulte o cadastro para vincular.';
   end if;
   insert into public.arthur_fornecedores(nome,cnpj,razao_social,categoria,criado_por)
   values (nome,cnpj,razao,categoria_editada,auth.uid()) returning * into s;
  end if;
  insert into public.arthur_fornecedor_vinculos(proposta_id,fornecedor_id,usuario_id,request_id,conversa_id,anexos)
   values(p_id,s.id,auth.uid(),a.request_id,c.id,coalesce(d->'anexos','[]'));
  for v in select acao,resultado from public.arthur_acoes_pendentes
   where usuario_id=auth.uid() and request_id=a.request_id and status='confirmada' and acao in ('criar_financeiro','baixar_financeiro')
  loop
   if coalesce(v.resultado->>'titulo_id',v.resultado->>'id','') ~ '^[0-9]+$' then
    perform public.arthur_vincular_titulo_fornecedor(p_id,s.id,coalesce(v.resultado->>'titulo_id',v.resultado->>'id')::bigint);
   end if;
  end loop;
  if coalesce(d->>'titulo_id','') ~ '^[0-9]+$' then
   perform public.arthur_vincular_titulo_fornecedor(p_id,s.id,(d->>'titulo_id')::bigint);
  end if;
  select jsonb_build_object('tabela','arthur_fornecedores','id',f.id,'nome',f.nome) into result
   from public.arthur_fornecedores f join public.arthur_fornecedor_vinculos l on l.fornecedor_id=f.id where l.proposta_id=p_id;
 end if;
 if result is null then raise exception 'Não foi possível reler a alteração'; end if;
 update public.arthur_acoes_pendentes set status='confirmada',resultado=result,concluido_em=now() where id=p_id;
 return jsonb_build_object('status','confirmada','resultado',result);
end
$$;
revoke all on function public.arthur_vincular_titulo_fornecedor(uuid,uuid,bigint) from public,anon,authenticated;
revoke all on function public.arthur_vincular_fornecedor_da_acao() from public,anon,authenticated;
revoke all on function public.arthur_buscar_fornecedor(text,text),public.arthur_extrato_fornecedor(uuid),
 public.arthur_confirmar_cadastro(uuid,boolean,jsonb) from public,anon;
grant execute on function public.arthur_buscar_fornecedor(text,text),public.arthur_extrato_fornecedor(uuid),
 public.arthur_confirmar_cadastro(uuid,boolean,jsonb) to authenticated;
commit;
