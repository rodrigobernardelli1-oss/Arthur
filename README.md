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

### Gerenciar Seus chats

Aplique `supabase/migrations/20261217_arthur_gerenciar_chats.sql` após as migrações do histórico de conversas e de preferências de respostas. As ações ficam disponíveis quando o Supabase expõe os campos da migração.

O alfinete mantém a conversa no topo da lista. Arquivar guarda a conversa na seção **Arquivados** da pasta atual. A seta de restauração traz o chat de volta à lista ativa.

A lixeira pede confirmação e oferece cinco segundos para desfazer. Se a página for fechada antes do fim da contagem, a exclusão é cancelada. No fim da contagem, o Supabase apaga a conversa, as mensagens e as preferências de resposta do proprietário. A ação preserva cópias exportadas, registros de outros módulos e arquivos no Storage.
