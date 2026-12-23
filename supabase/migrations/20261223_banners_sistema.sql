-- Gerenciamento de banners do sistema. Execute no projeto Supabase Arthur.
begin;
create or replace function public.arthur_pode_gerenciar_banners()
returns boolean language sql stable security invoker set search_path = '' as $$
  select auth.uid() is not null and
    encode(sha256(convert_to(lower(coalesce(auth.jwt()->>'email','')), 'UTF8')), 'hex') =
    'fd81745173a5a4f847b04a09c06600fcc4ef935ad17bd26e2963d555eee7823b';
$$;
revoke all on function public.arthur_pode_gerenciar_banners() from public;
grant execute on function public.arthur_pode_gerenciar_banners() to authenticated;

create table if not exists public.arthur_banners_sistema (
  slug text primary key,
  title text not null check (char_length(title) between 1 and 120),
  subtitle text not null check (char_length(subtitle) between 1 and 160),
  date date not null default current_date,
  sections jsonb not null default '[]'::jsonb check (jsonb_typeof(sections)='array'),
  active boolean not null default true,
  image text not null default '',
  image_path text,
  created_at timestamptz not null default now()
);
alter table public.arthur_banners_sistema enable row level security;
revoke all on public.arthur_banners_sistema from anon;
grant select, insert, update, delete on public.arthur_banners_sistema to authenticated;
drop policy if exists arthur_banner_read on public.arthur_banners_sistema;
create policy arthur_banner_read on public.arthur_banners_sistema for select to authenticated
  using (active or public.arthur_pode_gerenciar_banners());
drop policy if exists arthur_banner_insert on public.arthur_banners_sistema;
create policy arthur_banner_insert on public.arthur_banners_sistema for insert to authenticated
  with check (public.arthur_pode_gerenciar_banners());
drop policy if exists arthur_banner_update on public.arthur_banners_sistema;
create policy arthur_banner_update on public.arthur_banners_sistema for update to authenticated
  using (public.arthur_pode_gerenciar_banners()) with check (public.arthur_pode_gerenciar_banners());
drop policy if exists arthur_banner_delete on public.arthur_banners_sistema;
create policy arthur_banner_delete on public.arthur_banners_sistema for delete to authenticated
  using (public.arthur_pode_gerenciar_banners());

create or replace function public.arthur_banners_mostrar_apenas(p_slug text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not public.arthur_pode_gerenciar_banners() then raise exception 'Acesso negado'; end if;
  if not exists(select 1 from public.arthur_banners_sistema where slug=p_slug) then
    raise exception 'Banner não encontrado';
  end if;
  update public.arthur_banners_sistema set active=(slug=p_slug);
end;
$$;
revoke all on function public.arthur_banners_mostrar_apenas(text) from public;
grant execute on function public.arthur_banners_mostrar_apenas(text) to authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('arthur-banners','arthur-banners',false,5242880,array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

-- As restrições também protegem contra políticas permissivas preexistentes.
drop policy if exists arthur_banners_storage_insert_guard on storage.objects;
create policy arthur_banners_storage_insert_guard on storage.objects as restrictive for insert to public
  with check (bucket_id <> 'arthur-banners' or public.arthur_pode_gerenciar_banners());
drop policy if exists arthur_banners_storage_update_guard on storage.objects;
create policy arthur_banners_storage_update_guard on storage.objects as restrictive for update to public
  using (bucket_id <> 'arthur-banners' or public.arthur_pode_gerenciar_banners())
  with check (bucket_id <> 'arthur-banners' or public.arthur_pode_gerenciar_banners());
drop policy if exists arthur_banners_storage_delete_guard on storage.objects;
create policy arthur_banners_storage_delete_guard on storage.objects as restrictive for delete to public
  using (bucket_id <> 'arthur-banners' or public.arthur_pode_gerenciar_banners());
-- A função é chamada também por políticas restritivas para sessões anônimas.
grant execute on function public.arthur_pode_gerenciar_banners() to anon;
drop policy if exists arthur_banners_storage_read_guard on storage.objects;
create policy arthur_banners_storage_read_guard on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'arthur-banners' or public.arthur_pode_gerenciar_banners()
    or exists(select 1 from public.arthur_banners_sistema b where b.active and b.image_path=storage.objects.name));
drop policy if exists arthur_banners_storage_anon_guard on storage.objects;
create policy arthur_banners_storage_anon_guard on storage.objects as restrictive for select to anon
  using (bucket_id <> 'arthur-banners');
drop policy if exists arthur_banners_storage_read on storage.objects;
create policy arthur_banners_storage_read on storage.objects for select to authenticated
  using (bucket_id='arthur-banners' and (public.arthur_pode_gerenciar_banners()
    or exists(select 1 from public.arthur_banners_sistema b where b.active and b.image_path=storage.objects.name)));
drop policy if exists arthur_banners_storage_insert on storage.objects;
create policy arthur_banners_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id='arthur-banners' and public.arthur_pode_gerenciar_banners());
drop policy if exists arthur_banners_storage_delete on storage.objects;
create policy arthur_banners_storage_delete on storage.objects for delete to authenticated
  using (bucket_id='arthur-banners' and public.arthur_pode_gerenciar_banners());
insert into public.arthur_banners_sistema (slug,title,subtitle,date,sections,active,image) values ('novidades-2026-12-23','Novidades do Arthur 3.0','Comandos, rolagem e privacidade','2026-12-23','[{"title":"Comandos no chat","text":"Use / no campo de mensagem para acessar os comandos disponíveis e escolher uma ação para a conversa."},{"title":"Voltar ao fim da conversa","text":"Ao subir no histórico, use o botão de seta para retornar suavemente às mensagens mais recentes."},{"title":"Busca e navegação","text":"No menu do chat, selecione Buscar para localizar palavras e frases, conferir a quantidade de ocorrências e navegar entre elas."},{"title":"Revisão de lançamentos","text":"Quando houver uma ação para registrar ou excluir dados, revise os detalhes e confirme a operação antes de alterar os módulos."},{"title":"Arquivos e tarefas","text":"Acompanhe o andamento das tarefas e consulte os anexos na conversa. A continuidade em segundo plano depende do processamento no servidor."},{"title":"Privacidade e segurança","text":"Revise os acessos da sua conta e as opções de privacidade nas configurações do sistema."}]'::jsonb,true,'/atualizacoes/novidades-comandos-rolagem.webp') on conflict (slug) do nothing;
insert into public.arthur_banners_sistema (slug,title,subtitle,date,sections,active,image) values ('busca-e-confirmacao','Novidades do Arthur 3.0','Busca e confirmação de ações','2026-12-23','[{"title":"Busca nas conversas","text":"Abra os três pontinhos de um chat e selecione Buscar. Digite uma palavra ou frase para destacar as ocorrências, ver a quantidade e navegar entre os resultados."},{"title":"Lançamentos com confirmação","text":"Quando o Arthur preparar uma alteração, o link Lançar informação no banco de dados permite revisar os dados e escolher Lançar ou Não."},{"title":"Revisão de exclusões","text":"A interface também oferece revisão de exclusões antes da confirmação. A execução de exclusões depende da atualização correspondente no Supabase."}]'::jsonb,true,'/atualizacoes/novidades-arthur-3.webp') on conflict (slug) do nothing;
commit;
