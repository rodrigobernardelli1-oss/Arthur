export const CHATGPT_SECTORS = {
  agente: { label: "Agente Arthur", folder: "👨 Agente Arthur" },
  financeiro: { label: "Financeiro", folder: "💲 Financeiro" },
  producao: { label: "Produção e OS", folder: "🏭 Produção e OS" },
  logistica: { label: "Logística e Veículos", folder: "🚚 Logística e Veículos" }
};

export const CHATGPT_IMPORT_LIMIT = 500000;

export function exportPrompt(sector) {
  const label = CHATGPT_SECTORS[sector]?.label || "";
  return `Arthur, prepare uma exportação para o Arthur 3.0 da conversa atual, somente do setor ${label}. Use tudo que estiver disponível nesta conversa. Preserve nomes, valores, datas, documentos, OS, fornecedores, decisões, correções, pendências e regras. Organize por assunto e mantenha a origem e a data de cada informação quando conhecidas. Diferencie dados confirmados, históricos e estimativas. Não invente dados nem inclua senhas, chaves ou informações pessoais sem relação com o setor. Indique anexos citados cujo conteúdo não esteja disponível e eventuais lacunas. Se não couber em uma resposta, entregue partes numeradas e avise para eu pedir a próxima. Quero o conteúdo completo disponível, sem resumir itens importantes.`;
}
