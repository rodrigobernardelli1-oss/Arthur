import test from "node:test";
import assert from "node:assert/strict";
import {paymentHistoryIntent, paymentMentions, scanPaymentHistory, formatPaymentHistory,
  reportedPaymentIntent, reportedPaymentDate, reconcileReportedPayments, resolvePaymentConflicts} from "../lib/payment-history-scan.js";

const today="2026-12-22";
test("datas e pedidos de pagamento",()=>{
 for(const [text,from,to] of [
  ["Quais contas paguei ontem?","2026-12-21","2026-12-21"],
  ["Me passe os pagamentos de 01/12 a 21/12/2026","2026-12-01","2026-12-21"],
  ["Quais pagamentos fiz nos últimos 7 dias?","2026-12-16","2026-12-22"]
 ]){
  const q=paymentHistoryIntent(text,today);
  assert.deepEqual([q.from,q.to],[from,to]);assert.deepEqual(q.terms,[]);
 }
 assert.equal(paymentHistoryIntent("Paguei Ateliê Fabiana",today),null);
 assert.equal(reportedPaymentIntent("Não paguei o boleto",today),false);
 assert.equal(reportedPaymentIntent("Paguei o boleto?",today),false);
 assert.equal(reportedPaymentIntent("Paguei o posto hoje",today),true);
 assert.equal(reportedPaymentDate("Paguei boleto com vencimento em 25/12/2026",today),"");
 assert.equal(reportedPaymentDate("Paguei posto em 18/12/2026",today),"2026-12-18");
});
test("instruções de apresentação não viram filtro de favorecido",()=>{
 const prompt="ok agora, me passe a lista de contas que paguei do dia 20/12 a 23/12 - lista completa com boletos, pix, comprovantes, sempre tudo bem organizado em tabela";
 assert.deepEqual(paymentHistoryIntent(prompt,"2026-12-24"),
  {mode:"paid",from:"2026-12-20",to:"2026-12-23",terms:[]});
 const specific=paymentHistoryIntent("Mostre pagamentos da Micaty em dezembro, com emojis e em tabela","2026-12-24");
 assert.deepEqual(specific.terms,["micaty"]);
});
test("relatos e referências mantêm data e não aceitam previsão",()=>{
 const q=paymentHistoryIntent("Quais pagamentos fiz em 18/12/2026?",today);
 const row={id:1,papel:"user",criado_em:"2026-12-18T15:00:00Z"};
 assert.equal(paymentMentions({...row,conteudo:"pago Ateliê Fabiana"},"arthur_mensagens",q).length,1);
 assert.equal(paymentMentions({...row,conteudo:"não paguei o boleto"},"arthur_mensagens",q).length,0);
 assert.equal(paymentMentions({...row,conteudo:"vou pagar amanhã"},"arthur_mensagens",q).length,0);
 assert.equal(paymentMentions({...row,conteudo:"Ateliê Fabiana ✅ baixa informada em 18/12/2026"},"arthur_base_conhecimento",q)[0].date,"2026-12-18");
});
function mock(data){
 const writes=[];
 class Query {
  constructor(t){this.t=t;this.filters=[];}
  select(){return this} eq(k,v){this.filters.push(r=>r[k]===v);return this}
  in(k,v){this.filters.push(r=>v.includes(r[k]));return this}
  lt(k,v){this.filters.push(r=>r[k]<v);return this}
  or(){return this}
  order(k,{ascending=true}={}){this.orderBy=k;this.ascending=ascending;return this}
  range(a,b){const rows=(data[this.t]||[]).filter(r=>this.filters.every(f=>f(r)))
    .sort((x,y)=>(this.ascending?1:-1)*String(x[this.orderBy]).localeCompare(String(y[this.orderBy]),"en",{numeric:true}));return Promise.resolve({data:rows.slice(a,b+1),count:rows.length,error:null})}
  insert(row){writes.push(row);return Promise.resolve({error:null})}
 }
 return {from:t=>new Query(t),rpc:async()=>({data:{status:"confirmada"},error:null}),writes};
}
test("varre além da primeira página e inclui despesas diversas",async()=>{
 const db=mock({financeiro_lancamentos:[{id:1,tipo:"conta_pagar",favorecido:"Posto Central",valor:200,status:"pago",data_movimento:"2026-12-18"}],
  arthur_mensagens:Array.from({length:421},(_,i)=>({id:i+1,usuario_id:"u",papel:"user",conteudo:i===0?"pago Ateliê Fabiana":"vou pagar depois",criado_em:"2026-12-18T15:00:00Z"})),
  retiradas:[{id:1,data:"2026-12-18",favorecido:"Rodrigo",valor:50}]});
 const result=await scanPaymentHistory(db,"u",paymentHistoryIntent("Quais pagamentos fiz em 18/12/2026?",today));
 assert.equal(result.complete,true);assert.equal(result.coverage.find(r=>r.table==="arthur_mensagens").read,421);assert.equal(result.mentions.length,1);assert.equal(result.rows.length,2);
 assert.match(formatPaymentHistory(result),/Posto Central/);assert.match(formatPaymentHistory(result),/Ateliê Fabiana/);
});
test("baixa somente título único e preserva ambiguidade",async()=>{
 const db=mock({financeiro_lancamentos:[
  {id:1,tipo:"conta_pagar",descricao:"Posto Central",favorecido:"Posto Central",valor:200,status:"aberto",atualizado_em:"v1"},
  {id:2,tipo:"salario",descricao:"João Silva",favorecido:"João Silva",valor:100,status:"aberto",atualizado_em:"v1"},
  {id:3,tipo:"salario",descricao:"João Silva",favorecido:"João Silva",valor:100,status:"aberto",atualizado_em:"v1"}
 ]});
 const result={query:{mode:"reconcile"},rows:[],mentions:[
  {id:10,kind:"relato",text:"paguei Posto Central R$ 200,00",reported:"2026-12-18"},
  {id:11,kind:"relato",text:"paguei João Silva R$ 100,00",reported:"2026-12-18"}
 ]};
 const r=await reconcileReportedPayments(db,"u",result,x=>x,today);
 assert.equal(r.saved,1);assert.equal(r.pending,1);assert.equal(db.writes.length,1);
 assert.equal(db.writes[0].dados.registro_id,"1");assert.equal(db.writes[0].dados.data_assumida,true);
});

test("cadastro antigo aberto não sobrescreve baixa com documento e valor idênticos",()=>{
 const result={rows:[{id:1,source:"financeiro_lancamentos",status:"pago",favorecido:"Posto Central",documento:"123",valor:200}],
  openRows:[{id:9,source:"contas_pagar",fornecedor:"Posto Central",documento:"123",valor:200},
   {id:10,source:"contas_pagar",fornecedor:"Posto Central",documento:"124",valor:200}]};
 resolvePaymentConflicts(result);
 assert.equal(result.openRows.length,1);assert.equal(result.openRows[0].documento,"124");
 assert.equal(result.legacyConflicts.length,1);
});

test("fechamento histórico como fonte sem somar títulos em aberto",async()=>{
 const {paymentReportEntries}=await import("../lib/payment-report-document.js");
 const q=paymentHistoryIntent("Liste pagamentos de novembro em tabela",today);
 const doc={id:"nov",titulo:"MegaSul_Fechamento_Novembro_2026.pdf",conteudo:[
   "Pagamentos de novembro",
   "01/11 · dom Variável Creta",
   "Pago · Vencimento a conferir",
   "Cupom de compra mista.",
   "R$ 158,78",
   "Em aberto para pagamento",
   "04/11 · qua Papel",
   "Em aberto",
   "R$ 45,00"
  ].join("\n")};
 const entries=paymentReportEntries(doc,q);
 assert.deepEqual(entries.map(({name,date,amount})=>({name,date,amount})),
   [{name:"Creta",date:"2026-11-01",amount:"158,78"}]);
 const {renderPaymentReport}=await import("../lib/payment-report.mjs");
 const report=renderPaymentReport({query:q,complete:true,rows:[],mentions:entries});
 assert.match(report,/Pagamentos em relatórios históricos/);
 assert.match(report,/Creta/);
 assert.doesNotMatch(report,/R\$\s*0,00|Papel/);
});


test("orientações e homologação não aparecem como relatos de pagamento",async()=>{
 const db=mock({arthur_mensagens:[
  {id:1,usuario_id:"u",papel:"user",criado_em:"2026-12-18",conteudo:"✅ Pago em dia — 0 dias de atraso."},
  {id:2,usuario_id:"u",papel:"user",criado_em:"2026-12-18",conteudo:"Paguei parcialmente TESTE HOMOLOGACAO ARTHUR 2412 R$ 40,00"},
  {id:3,usuario_id:"u",papel:"user",criado_em:"2026-12-18",conteudo:"Paguei Oficina Central R$ 20,00"}
 ]});
 const r=await scanPaymentHistory(db,"u",paymentHistoryIntent("Quais pagamentos fiz em 18/12/2026?",today));
 assert.deepEqual(r.mentions.filter(m=>m.confirmation).map(m=>m.id),[3]);
});
