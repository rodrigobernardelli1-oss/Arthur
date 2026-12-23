import test from "node:test";
import assert from "node:assert/strict";
import {financialReportIntent,isAcknowledgement} from "../lib/financial-report-intent.mjs";
import {renderClosingReport} from "../lib/financial-closing-report.mjs";
const history=[
 {role:"user",content:"Quero um relatório das contas pagas em novembro em PDF. Marque se pago em dia ou com atraso e quantos dias. Separe contas em aberto."},
 {role:"assistant",content:"Fechamento financeiro de novembro · 01/11/2026 a 30/11/2026"}
];
test("continua outubro com PDF e seções",()=>{
 const q=financialReportIntent("da mesma forma fazer com o mes de outubro",history,"2026-12-23","💲 Financeiro");
 assert.deepEqual(q,{from:"2026-10-01",to:"2026-10-31",pdf:true,includeOpen:true,mode:"paid",terms:[]});
});
test("continuação do período explícito",()=>{
 const h=[{role:"user",content:"isso o padrão é esse para todos os chats agora faça um outro relatorio do dia 01/12 a dia 23/12 bem organizado em pdf"}];
 const q=financialReportIntent("si mas voce deve fazer com tudo que ja ta pago entende??",h,"2026-12-23","💲 Financeiro");
 assert.equal(q.from,"2026-12-01");assert.equal(q.to,"2026-12-23");assert.equal(q.pdf,true);
});
test("agradecimento não dispara busca",()=>{
 assert.equal(isAcknowledgement("ok depois irei fazer a conferencia obrigado"),true);
 assert.equal(isAcknowledgement("ok depois verifique quanto paguei"),false);
 assert.equal(financialReportIntent("ok depois irei fazer a conferencia obrigado",history,"2026-12-23","💲 Financeiro"),null);
});
test("pagamentos calculam atraso e aberto fica separado",()=>{
 const result={query:{from:"2026-10-01",to:"2026-10-31"},complete:true,coverage:[],rows:[
  {source:"financeiro_lancamentos",name:"Fornecedor A",date:"2026-10-08",vencimento:"2026-10-05",valor:100,documento:"123"},
  {source:"financeiro_lancamentos",name:"Fornecedor B",date:"2026-10-09",vencimento:"2026-10-09",valor:20,documento:"124"}
 ]};
 const open=[{complete:true,rows:[{source:"financeiro_lancamentos",favorecido:"Fornecedor C",vencimento:"2026-10-12",valor:50,status:"aberto"}]}];
 const out=renderClosingReport(result,open,true);
 assert.match(out,/3 dia\(s\) de atraso/);assert.match(out,/Pago em dia/);
 assert.match(out,/Contas em aberto/);assert.match(out,/120,00/);assert.match(out,/50,00/);
});
test("não transforma trechos soltos, anexos e totais históricos em pagamentos",()=>{
 const r={query:{from:"2026-10-01",to:"2026-10-31"},rows:[],complete:true,coverage:[],
 mentions:[{text:"Total pago R$ 4.445,00",date:"2026-10-23",title:"Backup diário"},
 {text:"Saldo devedor R$ 6.679,64",date:"2026-10-23",title:"Backup diário"}],
 pendingDocuments:[{name:"IMG_2136.jpeg",reported:"2026-12-21"}]};
 const out=renderClosingReport(r,[{complete:true,rows:[]}],true);
 assert.doesNotMatch(out,/IMG_2136|4\.445|6\.679|R\$\s*0,00|\| Vencimento/);
 assert.match(out,/não confirma ausência de pagamentos/);
});
