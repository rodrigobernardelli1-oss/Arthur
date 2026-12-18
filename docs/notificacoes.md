# Notificações do Arthur

## Preparação

1. Execute a migração `supabase/migrations/20261218_arthur_push.sql` no SQL Editor do projeto Supabase. Ela cria apenas as tabelas de inscrições e entregas.
2. No ambiente local, execute `npm run push:keys` e guarde os três valores em local seguro. Não envie a chave privada nem o segredo ao chat ou ao Git.
3. Na Vercel, em Settings → Environment Variables, adicione `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET` e `SUPABASE_SERVICE_ROLE_KEY` ao ambiente Production. A última é a chave de servidor do projeto Supabase, com acesso privilegiado. Mantenha-a exclusivamente no servidor, sem prefixo NEXT_PUBLIC. As variáveis públicas do Supabase já usadas pelo Arthur também são necessárias.
4. Faça novo deploy. O agendamento em vercel.json executa diariamente às 11h UTC (08h de Brasília). O horário pode variar conforme o plano da Vercel. Não altere as chaves VAPID sem orientar os usuários a reativar as notificações.
5. Em Configurações → Notificações, cada pessoa ativa o próprio aparelho, escolhe os alertas e usa Enviar teste. No iPhone/iPad, abra o app adicionado à Tela de Início e permita notificações.

## Dados e privacidade

Os alertas consultam lançamentos financeiros operacionais em aberto e o saldo calculado por conta com saldo inicial registrado. Fotografias históricas não comprovam vencimento ou saldo atual. O resumo opcional e os valores na tela bloqueada são configurações por aparelho. Sem saldo inicial, a conta não entra no alerta de saldo. Uma entrega diária é registrada por inscrição para evitar duplicatas. O teste confirma aceitação pelo serviço de push, não leitura pelo aparelho.
