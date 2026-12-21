-- Une cópias privadas dos históricos. Os originais permanecem arquivados.
begin;
create or replace function public.arthur_unir_financeiro_total()
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 u uuid := auth.uid(); target uuid; src record; m record; b record;
 n bigint := 0; sources integer := 0; backups integer := 0;
 ids uuid[] := array[]::uuid[];
 links text[] := array[
 '6af4a953-a0b0-83e9-b935-b15526c3c782',
 '6b267d56-0df8-83e8-8ea4-6537e1868f22',
 '6b292ba1-a7f4-83e8-8033-ced939a5e617'];
 link text;
begin
 if u is null then raise exception 'Sessão inválida'; end if;
 perform pg_advisory_xact_lock(hashtext(u::text || ':financeiro-total'));
 select id into target from public.arthur_conversas
 where usuario_id=u and titulo='Financeiro Total' and excluir_apos is null
 order by criado_em limit 1;
 if target is null then
   target:=gen_random_uuid();
   insert into public.arthur_conversas(id,usuario_id,titulo,pasta,fixado_em)
   values(target,u,'Financeiro Total','💲 Financeiro',now());
 end if;
 foreach link in array links loop
   for src in select distinct c.id from public.arthur_conversas c
     join public.arthur_mensagens x on x.conversa_id=c.id and x.usuario_id=u
     where c.usuario_id=u and c.id<>target and c.excluir_apos is null
       and x.anexo->>'sourceUrl' like '%/c/'||link
   loop
     if not src.id=any(ids) then ids:=array_append(ids,src.id); end if;
   end loop;
 end loop;
 -- Os chats operacionais existentes vêm depois dos históricos importados.
 for src in select c.id from public.arthur_conversas c
   where c.usuario_id=u and c.pasta='💲 Financeiro' and c.id<>target
     and not c.id=any(ids) and c.arquivado_em is null and c.excluir_apos is null
     and not exists(select 1 from public.arthur_mensagens x where x.conversa_id=c.id
       and x.usuario_id=u and x.anexo->>'origem'='ChatGPT')
   order by c.criado_em,c.id
 loop ids:=array_append(ids,src.id); end loop;
 foreach target in array array[target] loop
   -- Reservamos a primeira parte do histórico para cópias ordenadas.
   n:=0;
   foreach link in array links loop
     for src in select c.id from public.arthur_conversas c where c.id=any(ids)
       and exists(select 1 from public.arthur_mensagens x where x.conversa_id=c.id
         and x.usuario_id=u and x.anexo->>'sourceUrl' like '%/c/'||link)
       order by c.criado_em,c.id
     loop
       sources:=sources+1;
       for m in select * from public.arthur_mensagens where conversa_id=src.id and usuario_id=u order by criado_em,id loop
         n:=n+1;
         insert into public.arthur_mensagens(conversa_id,usuario_id,request_id,papel,conteudo,anexo,criado_em)
         values(target,u,'financeiro-total:'||u||':'||m.id,m.papel,m.conteudo,m.anexo,
           '1900-01-01'::timestamptz+n*interval '1 millisecond')
         on conflict(request_id,papel) do update set criado_em=excluded.criado_em,conteudo=excluded.conteudo,anexo=excluded.anexo;
       end loop;
     end loop;
   end loop;
   -- Os backups já importados na base são incluídos integralmente como registros datados.
   for b in select * from public.arthur_base_conhecimento
     where empresa_id='MEGA_SUL' and ativo and modulo='💲 Financeiro'
       and (titulo ilike '%backup%' or arquivo_nome ilike '%backup%')
     order by coalesce(
       substring(coalesce(arquivo_nome,'')||' '||titulo||' '||left(conteudo,500) from '[0-9]{4}-[0-9]{2}-[0-9]{2}'),
       '9999-12-31'),coalesce(arquivo_nome,titulo),titulo,id
   loop
     n:=n+1; backups:=backups+1;
     insert into public.arthur_mensagens(conversa_id,usuario_id,request_id,papel,conteudo,criado_em)
     values(target,u,'financeiro-total-backup:'||u||':'||b.id,'assistant',
       '**Backup · '||b.titulo||'**' ||chr(10)||chr(10)||b.conteudo,
       '1900-01-01'::timestamptz+n*interval '1 millisecond')
     on conflict(request_id,papel) do update set criado_em=excluded.criado_em;
   end loop;
   for src in select c.id from public.arthur_conversas c where c.id=any(ids)
      and not exists(select 1 from public.arthur_mensagens x where x.conversa_id=c.id and x.usuario_id=u
        and x.anexo->>'sourceUrl' like any(array(select '%/c/'||l from unnest(links) l)))
      order by c.criado_em,c.id
   loop
     for m in select * from public.arthur_mensagens where conversa_id=src.id and usuario_id=u order by criado_em,id loop
       n:=n+1;
       insert into public.arthur_mensagens(conversa_id,usuario_id,request_id,papel,conteudo,anexo,criado_em)
       values(target,u,'financeiro-total:'||u||':'||m.id,m.papel,m.conteudo,m.anexo,
         '1900-01-01'::timestamptz+n*interval '1 millisecond')
       on conflict(request_id,papel) do update set criado_em=excluded.criado_em;
     end loop;
   end loop;
 end loop;
 if n>0 then
   update public.arthur_conversas set arquivado_em=now() where usuario_id=u and id=any(ids);
 end if;
 return jsonb_build_object('conversa_id',target,'mensagens',n,'historicos',sources,'partes_backup',backups);
end; $$;
revoke all on function public.arthur_unir_financeiro_total() from public,anon;
grant execute on function public.arthur_unir_financeiro_total() to authenticated;
commit;
