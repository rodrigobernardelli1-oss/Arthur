// Text payloads are plain text on the device. Rich emphasis is used in the settings preview.
export const TEST_SCENARIOS = [
  {id:"boleto",label:"Boletos · resumo",title:"🧾 Arthur · Boletos",rows:[["🔴 Atrasados","1"],["🟡 Vencem hoje","2"],["🟡 A vencer","3"]]},
  { id:"vencimento", label:"Boleto a vencer", title:"🟡 Arthur · Vencimento de hoje",
    rows:[["📄 Fornecedor","Exemplo Gráfica"],["💰 Valor","R$ 1.250,00"],["📅 Vencimento","Hoje"]] },
  { id:"lucro", label:"Lucro em alta", title:"🟢 Arthur · Lucro em alta",
    rows:[["⬆️ Lucro do período","R$ 8.450,00"],["📈 Variação","+12,5%"]] },
  { id:"prejuizo", label:"Resultado negativo", title:"🔴 Arthur · Resultado negativo",
    rows:[["⬇️ Resultado do período","−R$ 2.180,00"],["📉 Variação","−8,2%"]] },
  { id:"saldo", label:"Saldo baixo", title:"🟠 Arthur · Saldo baixo",
    rows:[["🏦 Conta","Banco de exemplo"],["💰 Saldo","R$ 420,00"]] }
];
export function testNotification(id) {
  const sample=TEST_SCENARIOS.find(s=>s.id===id);
  if (!sample) return null;
  return {title:sample.title,body:"🧪 TESTE · Dados fictícios\n"+sample.rows.map(([k,v])=>k+" · "+v).join("\n"),url:"/configuracoes"};
}
export function financialNotification(lines) {
  return {title:"💰 Arthur · Financeiro",body:lines.join("\n").slice(0,240),url:"/financeiro"};
}
