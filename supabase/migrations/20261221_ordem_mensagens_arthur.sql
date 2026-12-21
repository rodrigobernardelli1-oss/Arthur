-- Mantém as mensagens escritas no Arthur após os históricos e backups.
do $migration$
declare original text; revised text;
begin
 select pg_get_functiondef('public.arthur_unir_financeiro_total()'::regprocedure) into original;
 if position('As mensagens locais copiadas' in original)>0 then return; end if;
 revised:=replace(original, $old$return jsonb_build_object('conversa_id',target$old$,
 $new$
 -- As mensagens locais copiadas vêm após os históricos importados e os backups.
 with recentes as (
   select c.id,row_number() over(order by o.criado_em,o.id) as pos
   from public.arthur_mensagens c join public.arthur_mensagens o
     on c.request_id='financeiro-total:'||u||':'||o.id
   where c.conversa_id=target and c.usuario_id=u and o.usuario_id=u
     and coalesce(o.anexo->>'origem','')<>'ChatGPT' and o.request_id not like 'chatgpt:%'
 )
 update public.arthur_mensagens c
 set criado_em='1901-01-01'::timestamptz+recentes.pos*interval '1 millisecond'
 from recentes where c.id=recentes.id;
 return jsonb_build_object('conversa_id',target$new$);
 if revised=original then raise exception 'Versão da função diferente da esperada'; end if;
 execute revised;
end; $migration$;
