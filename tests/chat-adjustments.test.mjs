import test from "node:test";
import assert from "node:assert/strict";
import {chatCommand,commandMessage} from "../lib/slash-commands.js";
import {matchPaymentTitles,paymentFromReference,paymentIdentity} from "../lib/payment-title-identity.mjs";
import {paymentHistoryIntent,reportedPaymentDate} from "../lib/payment-history-scan.js";
import {paymentReportStyle,renderPaymentReport} from "../lib/payment-report.mjs";
import {supplierFromText,renderSupplierLedger} from "../lib/supplier-registry.mjs";
import {approvedPattern} from "../lib/report-standards.js";

test("comandos equivalentes e download sem baixa",()=>{
 for(const [slash,natural,result] of [
  ["/varredura novembro","faz uma varredura dos pagamentos de novembro","varredura"],
  ["/baixar Micaty","baixa esse","baixar"],
  ["/salvar","salva esse boleto","salvar"],
  ["/excluir","tira esse lançamento duplicado","excluir"],
  ["/salvar-padrao","salva esse formato para os próximos relatórios","salvar-padrão"],
  ["/padronizar","organiza nesse padrão","padronizar"],
  ["/baixar o PDF","Baixar o PDF","download"]
 ]) {
  assert.equal(chatCommand(slash).command,result);
  assert.equal(chatCommand(natural).command,result);
 }
 assert.equal(chatCommand("quanto paguei?").command,"");
 assert.match(commandMessage("/baixar Micaty"),/Micaty/);
});

test("usa a mensagem selecionada para distinguir as parcelas e pede data sem confundir vencimento",()=>{
 const today="2026-12-24";
 const reference="Boleto: Micaty · Vencimento 11/11/2026 · Documento 1239 · R$ 611,65";
 const payment=paymentFromReference(reference,"baixa esse");
 const identity=paymentIdentity(payment);
 const titles=["2026-11-11","2026-12-11"].map((vencimento,i)=>({id:i, favorecido:"Micaty",documento:"1239",valor:611.65,vencimento}));
 assert.deepEqual(matchPaymentTitles(titles,identity).map(r=>r.id),[0]);
 assert.equal(reportedPaymentDate(payment,today),"");
 assert.equal(reportedPaymentDate("paguei a Micaty dia 11",today),"2026-12-11");
 assert.equal(paymentFromReference(reference+"\n"+reference,"baixa esse"),"");
});

test("renderiza valores cadastrados, sábado a sexta e data pendente",()=>{
 const q=paymentHistoryIntent("faz uma varredura dos pagamentos de novembro","2026-12-24");
 assert.deepEqual([q.from,q.to,q.terms],["2026-11-01","2026-11-30",[]]);
 const value=renderPaymentReport({query:q,rows:[
  {id:1,source:"financeiro_lancamentos",name:"Papel Teste",date:"2026-11-14",vencimento:"2026-11-11",competencia:"2026-11-01",valor:100,status:"pago"},
  {id:2,source:"financeiro_lancamentos",name:"Frete Teste",date:"2026-11-20",valor:25,status:"pago"},
  {id:3,source:"financeiro_lancamentos",name:"Data desconhecida",date:"1999-12-31",valor:999,status:"pago"}
 ],mentions:[],coverage:[{table:"financeiro_lancamentos",read:3,complete:true},{table:"contas_pagar",read:500,complete:false}],complete:false});
 assert.match(value,/14\/11\/2026 a 20\/11\/2026/);
 assert.match(value,/R\$\s*125,00/);
 assert.match(value,/Data (?:a confirmar|não confirmada)/i);
 assert.match(value,/contas_pagar · 500 registro\(s\) lido\(s\) · incompleta/);
 assert.doesNotMatch(value,/31\/12\/1999/);
});

test("cadastro vem da mensagem ou da própria resposta e extrato não soma título sem vínculo",()=>{
 for(const text of ["Cadastre fornecedor Papel Sintético","**Fornecedor:** Papel Sintético\nCNPJ: 11.222.333/0001-81\nCategoria: Papel"]){
  assert.equal(supplierFromText(text).nome,"Papel Sintético");
 }
 const novo=supplierFromText("Fornecedor: Papel Sintético\nCategoria: Combustível");
 assert.equal(novo.cnpj,"");
 assert.equal(novo.categoria,"Combustível");
 const answer=renderSupplierLedger(novo,[
  {valor:40,status:"pago",data_movimento:"2026-12-20",titulo_origem_id:1},
  {valor:60,status:"aberto",vencimento:"2026-12-11"}
 ],[2],{from:"2026-12-01",to:"2026-12-31"});
 assert.match(answer,/Pago .+40,00/);
 assert.match(answer,/Em aberto nos registros vinculados · R\$\s*60,00/);
 assert.match(answer,/1 título\(s\) antigo\(s\)/);
});

test("padrão usa a referência escolhida e conserva o escopo da proposta",()=>{
 const reference="Relatório semanal por data de pagamento.";
 assert.deepEqual(approvedPattern("/salvar-padrão",[{role:"assistant",content:"Outra resposta."}],"Financeiro",{requested:true,reference}),
  {folder:"Financeiro",content:reference});
});

test("data efetiva explicitada na referência mantém a baixa separada do vencimento",()=>{
 const payment=paymentFromReference(
  "Fornecedor: Micaty · Vencimento 11/11/2026 · Pago em 14/11/2026 · R$ 611,65","baixa esse");
 assert.equal(paymentIdentity(payment).dateISO,"2026-11-11");
 assert.equal(reportedPaymentDate(payment,"2026-12-24"),"2026-11-14");
});


test("formato aprovado mais específico reaplica lista sem perder os valores",()=>{
 const standards=[{conteudo:"Use tabelas"},{conteudo:"Apresente em lista sem tabelas"}];
 const report=renderPaymentReport({query:{},rows:[{name:"Fornecedor teste",date:"2026-12-21",vencimento:"2026-12-19",valor:123.45,status:"pago"}],complete:true},paymentReportStyle(standards));
 assert.doesNotMatch(report,/\| Favorecido/);
 assert.match(report,/Fornecedor teste.*19\/12\/2026.*123,45/);
});
