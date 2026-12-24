-- Catálogo derivado das mensagens. Mantém o histórico e os binários originais.
create or replace view public.arthur_arquivos_memoria
with (security_invoker = true) as
select
  m.id::text || ':' || f.ord::text as id,
  m.usuario_id,
  m.conversa_id,
  m.request_id,
  m.id as mensagem_id,
  f.ord as arquivo_ordem,
  m.papel,
  c.titulo,
  c.pasta,
  case when m.criado_em >= '2020-01-01' then m.criado_em end as criado_em,
  coalesce(nullif(f.item->>'filename',''),nullif(f.item->>'nome','')) as nome,
  f.item->>'mimeType' as mime_type,
  case when access.valido then known.bucket end as bucket,
  case when access.valido then known.caminho end as caminho,
  left(concat_ws(E'\n', left(m.conteudo,1200), left(related.conteudo,1200)),2400) as contexto
from public.arthur_mensagens m
join public.arthur_conversas c on c.id=m.conversa_id and c.usuario_id=m.usuario_id
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(m.anexo)='array' then m.anexo
       when jsonb_typeof(m.anexo)='object' then
         case when jsonb_typeof(m.anexo->'arquivos')='array' then m.anexo->'arquivos'
              when m.anexo ? 'filename' or m.anexo ? 'nome' then jsonb_build_array(m.anexo)
              else '[]'::jsonb end
         || case when jsonb_typeof(m.anexo->'pdf')='object' then jsonb_build_array(m.anexo->'pdf') else '[]'::jsonb end
       else '[]'::jsonb end
) with ordinality as f(item,ord)
cross join lateral (
  select coalesce(f.item->>'storageBucket','arthur-arte') as bucket,
         f.item->>'storagePath' as caminho
) known
cross join lateral (
  select known.bucket in ('arthur-anexos','arthur-arte')
    and starts_with(known.caminho,m.usuario_id::text||'/')
    and strpos(known.caminho,'..')=0 and strpos(known.caminho,chr(92))=0 as valido
) access
left join public.arthur_mensagens related
  on related.usuario_id=m.usuario_id and related.conversa_id=m.conversa_id
  and related.request_id=m.request_id
  and related.papel=case when m.papel='assistant' then 'user' else 'assistant' end
where jsonb_typeof(f.item)='object'
  and coalesce(nullif(f.item->>'filename',''),nullif(f.item->>'nome','')) is not null;

revoke all on public.arthur_arquivos_memoria from public, anon, authenticated;
grant select on public.arthur_arquivos_memoria to authenticated, service_role;
