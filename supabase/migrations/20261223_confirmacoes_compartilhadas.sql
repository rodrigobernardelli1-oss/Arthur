begin;
-- Mantém o registro da decisão e seus anexos disponíveis nos demais chats.
create or replace function public.arthur_memoria_acao_confirmada()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  chat uuid;
  msg text;
  info jsonb;
begin
  if new.status <> 'confirmada' then return new; end if;
  info := jsonb_strip_nulls(jsonb_build_object(
    'acao',new.acao,'dados',new.dados,'resultado',new.resultado));
  insert into public.arthur_memorias(categoria,chave,conteudo,fonte,ativo)
  values ('acao_confirmada','acao:'||new.id,
    'Alteração confirmada · '||info::text,'arthur_acoes_pendentes #'||new.id,true)
  on conflict (categoria,chave) do update set conteudo=excluded.conteudo,
    fonte=excluded.fonte,ativo=true,atualizado_em=now();
  if old.status is distinct from new.status
     and new.acao <> 'baixar_financeiro'
     and not (new.dados ? 'baixa_documentada') then
    select conversa_id into chat from public.arthur_mensagens
      where usuario_id=new.usuario_id and request_id=new.request_id and papel='assistant' limit 1;
    if chat is not null then
      msg := case when new.acao in ('excluir_financeiro','excluir_setor')
        then '✅ Exclusão confirmada' else '✅ Alteração confirmada' end ||
        coalesce(' · '||nullif(new.dados->>'descricao',''),'')||
        coalesce(' · '||nullif(new.dados->>'referencia',''),'')||'.';
      insert into public.arthur_mensagens(conversa_id,usuario_id,request_id,papel,conteudo,anexo)
      values(chat,new.usuario_id,'acao:'||new.id,'assistant',msg,
        jsonb_build_object('acao_confirmada',new.id))
      on conflict (request_id,papel) do nothing;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_arthur_memoria_acao on public.arthur_acoes_pendentes;
create trigger trg_arthur_memoria_acao after update of status,resultado on public.arthur_acoes_pendentes
for each row execute function public.arthur_memoria_acao_confirmada();
commit;
