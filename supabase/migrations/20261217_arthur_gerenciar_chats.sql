begin;

alter table public.arthur_conversas
  add column if not exists fixado_em timestamptz,
  add column if not exists arquivado_em timestamptz;

-- A chave por proprietário mantém as mensagens no mesmo chat e permite
-- remover o histórico em uma única transação. NOT VALID preserva legados órfãos.
create unique index if not exists arthur_conversas_id_usuario_idx
  on public.arthur_conversas (id, usuario_id);

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'arthur_mensagens_conversa_usuario_fk'
      and conrelid = 'public.arthur_mensagens'::regclass
  ) then
    alter table public.arthur_mensagens
      add constraint arthur_mensagens_conversa_usuario_fk
      foreign key (conversa_id, usuario_id)
      references public.arthur_conversas (id, usuario_id)
      on delete cascade not valid;
  end if;
end $$;

-- Reserva apenas o identificador para impedir restauração por uma gravação
-- atrasada. O título e o conteúdo da conversa são removidos.
create table if not exists public.arthur_conversas_excluidas (
  id uuid primary key,
  usuario_id uuid not null references auth.users(id) on delete cascade
);
alter table public.arthur_conversas_excluidas enable row level security;
revoke all on public.arthur_conversas_excluidas from anon, authenticated;

create or replace function public.arthur_impedir_recriacao_de_chat()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.id::text, 0));
  if exists (select 1 from public.arthur_conversas_excluidas where id = new.id) then
    raise exception 'Este chat foi excluído.';
  end if;
  return new;
end;
$$;

drop trigger if exists arthur_impedir_recriacao_de_chat on public.arthur_conversas;
create trigger arthur_impedir_recriacao_de_chat
  before insert on public.arthur_conversas
  for each row execute function public.arthur_impedir_recriacao_de_chat();

create or replace function public.arthur_excluir_chat(chat_id uuid)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null or chat_id is null then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(chat_id::text, 0));

  delete from public.arthur_conversas
    where id = chat_id and usuario_id = caller;

  if not found then
    return exists (
      select 1 from public.arthur_conversas_excluidas
      where id = chat_id and usuario_id = caller
    );
  end if;

  insert into public.arthur_conversas_excluidas (id, usuario_id) values (chat_id, caller);
  return true;
end;
$$;

revoke all on function public.arthur_excluir_chat(uuid) from public, anon;
grant execute on function public.arthur_excluir_chat(uuid) to authenticated;
revoke all on function public.arthur_impedir_recriacao_de_chat() from public, anon, authenticated;

commit;
