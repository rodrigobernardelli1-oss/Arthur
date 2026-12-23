# Backup Arthur 3.0

O módulo Backup fica na lateral, abaixo de Conferência de Artes. Escolha a data e o conteúdo geral, somente chats ou somente banco. O ZIP inclui Markdown, texto, PDF, JSON por grupo e manifesto de cobertura. Os anexos de chat armazenados na pasta autorizada são incluídos quando disponíveis.

## Ativação

1. Execute uma vez `supabase/07_arthur_backup.sql` no SQL Editor do projeto Supabase. A migração cria a auditoria de alterações e exclusões nas tabelas cadastradas que existem como tabelas físicas. Views são exportadas como posição atual.
2. Configure na Vercel as variáveis existentes do Supabase, incluindo `SUPABASE_SERVICE_ROLE_KEY`, URL e chave pública. Configure `ARTHUR_BACKUP_USER_ID` com o UUID da conta autorizada para o backup automático. Configure também `CRON_SECRET` para proteger os disparos automáticos. Mantenha a service role e o segredo apenas no servidor.
3. Faça o deploy e gere um backup manual para verificar o arquivo e os avisos em Backups salvos. A pasta privada `arthur-anexos` precisa existir no Storage.

## Agendamento

Os cron jobs da Vercel usam UTC. Às 02h59 UTC é iniciado o backup geral do dia em Brasília. Às 03h00 UTC é feita uma nova geração do dia anterior para incluir o fechamento. O segundo arquivo atualiza o backup automático da mesma data. O horário efetivo depende da precisão do agendador e do plano da Vercel. O servidor precisa estar configurado para Cron Jobs.

O backup automático atende exclusivamente à conta configurada em ARTHUR_BACKUP_USER_ID. Seus chats e registros privados são filtrados por esse ID. Fontes compartilhadas da Mega Sul são incluídas conforme o catálogo do Arthur. O servidor usa a chave de serviço para salvar o arquivo. O manual respeita as políticas RLS da sessão.

## Cobertura

As mensagens usam a data registrada em `criado_em`, no fuso de Brasília. Datas de importação podem diferir das datas originais. Alterações e exclusões são capturadas após a migração. Para períodos anteriores, o manifesto avisa que o histórico pode estar incompleto. Registros sem data de alteração são identificados como posição atual e não como fatos do dia escolhido.

Falhas de fontes e anexos geram um backup parcial com avisos. O limite atual é 64 MB descompactados por ZIP. Se ultrapassado, a geração falha sem salvar um ZIP truncado. A execução também depende dos limites de tempo e de armazenamento do provedor. O manifesto informa as fontes incluídas.
