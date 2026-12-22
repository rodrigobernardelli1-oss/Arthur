-- Execute após criar e confirmar o usuário no Authentication do Supabase.
-- Somente metadados administrados pelo servidor concedem acesso ao suporte.
update auth.users
set raw_app_meta_data=coalesce(raw_app_meta_data,'{}'::jsonb)||'{"arthur_role":"suporte"}'::jsonb
where lower(email)='eliassoaresdiniz2@gmail.com.br'
  and email_confirmed_at is not null;
