-- Organização de conversas privadas do Arthur. Não apaga a base de conhecimento.
begin;
alter table public.arthur_conversas
 add column if not exists fixado_em timestamptz,
 add column if not exists arquivado_em timestamptz,
 add column if not exists excluir_apos timestamptz;

create index if not exists idx_arthur_conversas_exclusao
 on public.arthur_conversas(excluir_apos) where excluir_apos is not null;

-- As funções conferem a propriedade da conversa. A exclusão é transacional.
create or replace function public.arthur_agendar_exclusao(p_id uuid)
returns timestamptz language plpgsql security definer set search_path=pg_catalog,public as $$
declare prazo timestamptz;
begin
 if auth.uid() is null then raise exception 'Sessão inválida'; end if;
 update public.arthur_conversas
 set excluir_apos=coalesce(excluir_apos,clock_timestamp()+interval '5 seconds')
 where id=p_id and usuario_id=auth.uid()
 returning excluir_apos into prazo;
 if not found then raise exception 'Conversa não encontrada'; end if;
 return prazo;
end; $$;

create or replace function public.arthur_desfazer_exclusao(p_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if auth.uid() is null then raise exception 'Sessão inválida'; end if;
 update public.arthur_conversas set excluir_apos=null
 where id=p_id and usuario_id=auth.uid() and excluir_apos>clock_timestamp();
 return found;
end; $$;

-- Função interna, sem acesso direto para usuários autenticados.
create or replace function public.arthur_apagar_conversa_vencida(p_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare dono uuid;
begin
 select usuario_id into dono from public.arthur_conversas
 where id=p_id and excluir_apos is not null and excluir_apos<=clock_timestamp() for update;
 if not found then return false; end if;
 if to_regclass('public.arthur_acoes_pendentes') is not null then
   execute 'delete from public.arthur_acoes_pendentes a where a.usuario_id=$2 and a.request_id in
     (select m.request_id from public.arthur_mensagens m where m.conversa_id=$1 and m.usuario_id=$2)' using p_id,dono;
 end if;
 delete from public.arthur_mensagens where conversa_id=p_id and usuario_id=dono;
 if to_regclass('public.arthur_resposta_interface') is not null then
   execute 'delete from public.arthur_resposta_interface where conversa_id=$1 and usuario_id=$2' using p_id,dono;
 end if;
 delete from public.arthur_conversas where id=p_id and usuario_id=dono;
 return true;
end; $$;

create or replace function public.arthur_finalizar_exclusao(p_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if auth.uid() is null then raise exception 'Sessão inválida'; end if;
 if not exists(select 1 from public.arthur_conversas where id=p_id and usuario_id=auth.uid()) then return true; end if;
 return public.arthur_apagar_conversa_vencida(p_id);
end; $$;

create or replace function public.arthur_limpar_exclusoes()
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare r record;
begin
 for r in select id from public.arthur_conversas
  where excluir_apos is not null and excluir_apos<=clock_timestamp() for update skip locked
 loop
  perform public.arthur_apagar_conversa_vencida(r.id);
 end loop;
end; $$;

revoke all on function public.arthur_agendar_exclusao(uuid), public.arthur_desfazer_exclusao(uuid),
 public.arthur_apagar_conversa_vencida(uuid), public.arthur_finalizar_exclusao(uuid),
 public.arthur_limpar_exclusoes() from public, anon, authenticated;
grant execute on function public.arthur_agendar_exclusao(uuid), public.arthur_desfazer_exclusao(uuid),
 public.arthur_finalizar_exclusao(uuid) to authenticated;

-- Limpeza de segurança se a aba fechar antes de concluir o contador.
-- Requer pg_cron disponível no projeto Supabase.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('arthur-limpar-exclusoes','* * * * *','select public.arthur_limpar_exclusoes()');
commit;
