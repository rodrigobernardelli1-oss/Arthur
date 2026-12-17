-- Ajusta o prazo de desfazer para dez segundos.
begin;
create or replace function public.arthur_agendar_exclusao(p_id uuid)
returns timestamptz language plpgsql security definer set search_path=pg_catalog,public as $$
declare prazo timestamptz;
begin
 if auth.uid() is null then raise exception 'Sessão inválida'; end if;
 update public.arthur_conversas
 set excluir_apos=coalesce(excluir_apos,clock_timestamp()+interval '10 seconds')
 where id=p_id and usuario_id=auth.uid()
 returning excluir_apos into prazo;
 if not found then raise exception 'Conversa não encontrada'; end if;
 return prazo;
end; $$;

-- O cliente usa a duração restante calculada pelo banco ao reabrir a página.
create or replace function public.arthur_tempo_exclusao(p_id uuid)
returns integer language plpgsql security definer set search_path=pg_catalog,public as $$
declare ms integer;
begin
 if auth.uid() is null then raise exception 'Sessão inválida'; end if;
 select greatest(0,least(10000,ceil(extract(epoch from (excluir_apos-clock_timestamp()))*1000)))::integer
 into ms from public.arthur_conversas where id=p_id and usuario_id=auth.uid() and excluir_apos is not null;
 return ms;
end; $$;
revoke all on function public.arthur_tempo_exclusao(uuid) from public,anon,authenticated;
grant execute on function public.arthur_tempo_exclusao(uuid), public.arthur_agendar_exclusao(uuid) to authenticated;

-- Limita prazos antigos que porventura estejam além da janela permitida.
update public.arthur_conversas set excluir_apos=least(excluir_apos,clock_timestamp()+interval '10 seconds')
 where excluir_apos is not null and excluir_apos>clock_timestamp()+interval '10 seconds';
commit;
