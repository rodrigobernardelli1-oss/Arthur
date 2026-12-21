-- Ordena os backups pela data de corte indicada no título.
do $migration$
declare original text; revised text;
begin
 select pg_get_functiondef('public.arthur_unir_financeiro_total()'::regprocedure) into original;
 revised:=replace(original,
 $old$substring(coalesce(arquivo_nome,'')||' '||titulo||' '||left(conteudo,500) from '[0-9]{4}-[0-9]{2}-[0-9]{2}')$old$,
 $new$coalesce(substring(titulo from '[0-9]{4}-[0-9]{2}-[0-9]{2}'),
 case when titulo ~ '[0-9]{2}/[0-9]{2}' then
 to_char(criado_em,'YYYY')||'-'||split_part(substring(titulo from '[0-9]{2}/[0-9]{2}'),'/',2)||'-'||split_part(substring(titulo from '[0-9]{2}/[0-9]{2}'),'/',1)
 end,substring(coalesce(arquivo_nome,'')||' '||left(conteudo,500) from '[0-9]{4}-[0-9]{2}-[0-9]{2}'))$new$);
 if revised=original then raise exception 'Versão da função diferente da esperada'; end if;
 execute revised;
end; $migration$;
