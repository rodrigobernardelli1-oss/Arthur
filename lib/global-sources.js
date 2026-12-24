import {memoryColumns} from "./confirmed-payment-memory.mjs";
export const SOURCES = {
  conversas: {
    table: "arthur_conversas",
    label: "Conversas privadas do usuário",
    columns: ["id","titulo","pasta","atualizado_em"],
    search: ["titulo","pasta"], userColumn: "usuario_id"
  },
  registros_operacionais: {
    table: "arthur_registros_operacionais",
    label: "Registros operacionais confirmados por setor",
    columns: ["id", "setor", "referencia", "descricao", "status", "data_referencia", "detalhes", "atualizado_em"],
    search: ["setor", "referencia", "descricao", "detalhes"],
    dateColumn: "data_referencia",
    notice: "Alterações confirmadas pelo agente. Consulte também as fotografias históricas; estes registros não alteram a fonte importada."
  },
  contas_receber: {
    table: "contas_receber_fotografias",
    label: "Contas a receber (fotografia do sistema)",
    columns: ["id", "data_base_fonte", "vencimento", "vencimento_data", "documento", "emissao", "cliente", "valor_numerico", "atraso_dias", "conta_bancaria", "fonte_arquivo"],
    search: ["documento", "cliente", "conta_bancaria", "fonte_arquivo"],
    dateColumn: "vencimento_data",
    snapshotColumn: "data_base_fonte",
    numericFields: ["valor_numerico", "atraso_dias"],
    notice: "É uma fotografia histórica importada do sistema; informe sempre a data-base e não diga que representa a situação de hoje."
  },
  ordens_producao: {
    table: "os_producao",
    label: "Ordens de serviço em produção",
    columns: ["id", "os_normalizada", "cliente", "descricao", "posicao", "previsao", "previsao_data", "valor_os_numerico", "valor_aberto_numerico", "qtd_producao"],
    search: ["os_normalizada", "cliente", "descricao", "posicao", "previsao"],
    dateColumn: "previsao_data",
    numericFields: ["valor_os_numerico", "valor_aberto_numerico", "qtd_producao"],
    notice: "A tela atual identifica estes dados como exportação histórica de 21/10/2026; não os apresente como posição ao vivo."
  },
  compras_cordoes: {
    table: "compras_cordoes",
    label: "Compras de cordões e gorgurões por OS",
    columns: ["id", "os_normalizada", "cliente", "material", "cor", "quantidade", "status", "observacoes", "fonte_arquivo"],
    search: ["os_normalizada", "cliente", "material", "cor", "status", "observacoes", "fonte_arquivo"],
    numericFields: ["quantidade"]
  },
  fretes: {
    table:"fretes",
    label:"Registros compartilhados de fretes",
    columns:["id","titulo","emitente","destinatario","volumes","dimensoes","pesos","peso_total","nota_fiscal","responsabilidade_frete","os_normalizada","transportadora","observacao","criado_em"],
    search:["titulo","emitente","destinatario","nota_fiscal","os_normalizada","transportadora","observacao"],
    dateColumn:"criado_em",
    notice:"Cadastro de fretes e cotações. A data do cadastro não comprova entrega nem pagamento."
  },
  contas_pagar: {
    table: "contas_pagar",
    label: "Contas a pagar cadastradas no Arthur 3.0",
    columns: ["id", "fornecedor", "documento", "emissao", "vencimento", "valor", "status", "forma_pagamento", "observacao"],
    search: ["fornecedor", "documento", "status", "forma_pagamento", "observacao"],
    dateColumn: "vencimento",
    numericFields: ["valor"]
  },
  retiradas: {
    table: "retiradas",
    label: "Retiradas registradas",
    columns: ["id", "data", "valor", "favorecido", "autorizada_por_rodrigo", "observacao"],
    search: ["favorecido", "observacao"],
    dateColumn: "data",
    numericFields: ["valor"]
  },
  financeiro_lancamentos: {
    table: "financeiro_lancamentos",
    label: "Lançamentos financeiros atuais",
    columns: ["id", "tipo", "descricao", "categoria", "favorecido", "documento", "competencia", "vencimento", "data_movimento", "valor", "status", "forma_pagamento", "conta_bancaria", "observacao", "origem", "criado_em"],
    search: ["tipo", "descricao", "categoria", "favorecido", "documento", "status", "conta_bancaria", "observacao"],
    dateColumn: "data_movimento",
    numericFields: ["valor"]
  },
  saldo_caixa: {
    table: "v_arthur_saldo_caixa",
    label: "Saldo calculado do caixa por conta",
    columns: ["conta_bancaria", "saldo", "atualizado_ate"],
    search: ["conta_bancaria"],
    numericFields: ["saldo"],
    notice: "Calculado dos lançamentos atuais. Só é confiável após cadastrar o saldo inicial e todos os movimentos de cada conta."
  },
  pagamentos_confirmados_chat: {
    table:"arthur_memoria_pagamentos",label:"Pagamentos confirmados no chat",
    columns:memoryColumns.split(","),
    search:["favorecido","documento","banco"],userColumn:"usuario_id",
    dateColumn:"efetivado_em",numericFields:["valor"],
    notice:"Declarações de pagamento do usuário são confirmação. Se valor ou data estiverem ausentes, informe só a lacuna. Não some novamente um título vinculado."
  },
  memorias: {
    table: "arthur_memorias",
    label: "Memórias salvas do Agente Arthur",
    columns: ["id", "categoria", "chave", "conteudo", "fonte", "ativo", "atualizado_em"],
    search: ["categoria", "chave", "conteudo", "fonte"],
    numericFields: []
  },
  conferencias_arte: {
    table: "arthur_conferencias_arte",
    label: "Histórico compartilhado de Conferência de Artes",
    columns: ["id", "cliente", "referencia", "ordem_servico", "produto", "arquivos", "status", "resultado", "search_text", "data_conferencia", "criado_em", "origem"],
    search: ["cliente", "referencia", "ordem_servico", "produto", "status", "resultado", "search_text"],
    dateColumn: "criado_em",
    numericFields: [],
    notice: "Fonte compartilhada de pareceres de arte persistidos no Supabase. REALIZADA_SEM_PARECER_IMPORTADO confirma que Rodrigo informou que houve conferência, mas o parecer técnico anterior não foi importado; não significa aprovação."
  },
  historico_conversas: {
    table: "arthur_mensagens",
    label: "Histórico privado das conversas do usuário",
    columns: ["id", "conversa_id", "request_id", "papel", "conteudo", "anexo", "criado_em"],
    search: ["conteudo"],
    userColumn: "usuario_id",
    defaultLimit: 12, maxLimit: 30, numericFields: [],
    notice: "Mensagens históricas ajudam a recuperar contexto e correções. Respostas antigas e datas sintéticas de importação não comprovam lançamentos nem posição atual."
  },
  ordens_memoria: {
    table:"arthur_memoria_os",label:"Catálogo de ordens de serviço na Memória",
    columns:["id","numero","cliente","descricao","entrega_prevista","quantidade","valor","situacao","observacao","fonte","conversa_id","arquivo_id","criado_em","atualizado_em"],
    search:["numero","cliente","descricao","situacao","observacao"],userColumn:"usuario_id",dateColumn:"entrega_prevista",numericFields:["valor","quantidade"],
    notice:"Cadastro consolidado por número de OS. Consulte a aba Ordens de serviço da Memória. Referência documental não comprova entrega nem recebimento."
  },
  arquivos_memoria: {
    table:"arthur_arquivos_memoria",label:"Arquivos privados do chat",
    columns:["id","nome","pasta","titulo","papel","criado_em","conversa_id","contexto"],
    search:["nome","titulo","contexto"],userColumn:"usuario_id",dateColumn:"criado_em",
    defaultLimit:12,maxLimit:40,
    notice:"Referência ao arquivo de um chat. Abra na Memória com /memoria?arquivo= seguido do id retornado."
  },
  base_conhecimento: {
    table: "arthur_base_conhecimento",
    label: "Base de conhecimento compartilhada do Arthur",
    columns: ["id", "titulo", "modulo", "arquivo_nome", "conteudo", "search_text", "criado_em"],
    search: ["titulo", "modulo", "arquivo_nome", "conteudo", "search_text"],
    dateColumn: "criado_em",
    activeColumn: "ativo",
    companyColumn: "empresa_id",
    companyValue: "MEGA_SUL",
    defaultLimit: 12,
    maxLimit: 50,
    numericFields: [],
    notice: "Informações documentais inseridas pela equipe. Cite o título, arquivo e data; quando uma regra/documento corrigir outro, respeite a versão mais recente."
  }
};
