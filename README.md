# Arthur 3.0 · Mega Sul (site base)

Telas prontas: login, Financeiro (contas a receber por fotografia), Produção e OS, Compras e Estoque. Os outros módulos aparecem como "ainda não montado".

## Como publicar
1. Supabase: rode 01_schema.sql e importe os CSVs (pacote Arthur_Supabase_v1.zip).
2. Supabase > Authentication > Users > Add user: crie o seu login (e-mail e senha).
3. Supabase > Project Settings > API: copie a "Project URL" e a chave "anon public".
4. GitHub: envie TODOS os arquivos desta pasta (não envie node_modules nem .env).
5. Vercel > Add New > Project > importe o repositório > Environment Variables:
   NEXT_PUBLIC_SUPABASE_URL = a Project URL
   NEXT_PUBLIC_SUPABASE_ANON_KEY = a chave anon public
6. Deploy. Se der erro, mande o log para o Arthur corrigir.

Nunca coloque a chave "service_role" no site.
