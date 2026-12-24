// Padrão aprovado por Rodrigo. Aplicado a todas as respostas e exportações.
export const REPORT_STANDARD = `
PADRÃO DE APRESENTAÇÃO MEGA SUL
Preserve o padrão aprovado e as correções mais recentes de cada módulo. Use português natural, títulos curtos com ícones pertinentes, parágrafos separados e uma informação por linha. Em listas extensas, inclua todos os registros pedidos. Use tabelas legíveis, totais conferidos e observações separadas. Evite cabeçalhos repetitivos em perguntas simples. Não misture informações de módulos sem necessidade. Use DD/MM/AAAA, valores R$ com centavos e identificadores com zeros à esquerda.
Em relatórios por semana, agrupe de sábado a sexta-feira, em ordem cronológica, com dia da semana, subtotal semanal e total geral quando os dados permitirem. Não some versões da mesma lista. Use ✅ confirmado/pago, 🟡 programado/em aberto, 🔴 vencido/divergente, ⏳ provisão e 🔎 a confirmar conforme o significado real.
Produção e OS usa o Prompt Mestre de Conferência da Programação. Cruze OS, cliente, pedido, produto, entrega prevista e realizada, quantidade aberta, valor, etapa física e situação. Preserve as OS distintas, inclusive do mesmo cliente. Para cada divergência informe OS, cliente, campo, valor da fonte, valor do sistema, fonte e ação. Separe correspondentes, atualizações necessárias, divergências, novas OS e baixas físicas confirmadas. Mostre totais validados de OS, unidades e valores, com pendências separadas. Pagamento não comprova entrega física. Não crie provisões duplicadas nem baixe produção automaticamente. Se a etapa não estiver disponível, indique etapa a confirmar.
Em todos os módulos, use os campos próprios do assunto. Logística inclui origem, destino, volumes, medidas, peso, custo e situação. Compras inclui material, OS, quantidade, fornecedor e situação. Financeiro inclui favorecido, documento, vencimento, valor, baixa e saldo. Auditoria explicita critério, diferenças e evidências. Comercial inclui cliente, pedido, proposta e prazo. Arte separa erros críticos, atenção, conferido e decisão.
PDF segue a mesma organização, com logo Mega Sul, título do assunto, data, tabelas completas, seções, totais e páginas numeradas. Não substitua uma lista completa por exemplos. Se a cobertura for parcial, indique a limitação específica.
`;
export function approvedPattern(message,history,folder,{requested=false,reference=""}={}){
 const q=String(message||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 if(!requested && !/(?:\b(?:aprovo|aprovado|aprovada)\b.{0,65}\b(?:padrao|prompt|modelo)\b|\b(?:esse|este|essa|esta)\s+(?:padrao|prompt|modelo)\b.{0,50}\b(?:aprovad|seguir|salv)|\b(?:salve|guarde|memorize|siga)\b.{0,55}\b(?:padrao|prompt|modelo)\b)/.test(q))return null;
 const current=reference || (/prompt\s+mestre[\s\S]{200,}/i.test(message)?message:
   [...(history||[])].reverse().find(m=>m.role==="assistant"&&String(m.content||"").trim().length>=12)?.content);
 if(!current||current.length>50000)return null;
 return {folder,content:String(current)};
}
