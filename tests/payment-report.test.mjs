import test from "node:test";
import assert from "node:assert/strict";
import {cents,buildPaymentReport,renderPaymentReport,unconfirmedPaymentActions} from "../lib/payment-report.mjs";
const query={from:"2026-12-01",to:"2026-12-19",mode:"paid"};
test("valores em centavos e limites",()=>{
 assert.equal(cents("R$ 1.952,45"),195245);
 assert.equal(cents("12.30"),1230);
 assert.equal(cents(null),null);
 assert.equal(cents("a apurar"),null);
});
test("semanas, datas e somas sem duplicar comprovantes e cadastros",()=>{
 const row={date:"2026-12-01",name:"Posto A",documento:"NFC 123",valor:"150.00",source:"financeiro_lancamentos",forma_pagamento:"Pix"};
 const result={query,complete:true,rows:[row,{...row,source:"contas_pagar"},{...row,documento:"NFC 124",valor:"149.00"},{...row,date:"2026-12-05",documento:"NFC 125",valor:"0.10"},{...row,date:"2026-12-20"}],mentions:[{text:"Pago Posto B",date:"2026-12-01",confirmation:true}],undated:[],pendingDocuments:[]};
 const r=buildPaymentReport(result);
 assert.equal(r.total,29910);assert.equal(r.rows.length,3);assert.equal(r.groups.size,2);
 assert.match(renderPaymentReport(result),/299,10/);
 assert.match(renderPaymentReport(result),/Pagamentos informados em conversa/);
});
test("não soma datas assumidas, retiradas e documentos pendentes",()=>{
 const r=buildPaymentReport({query,complete:false,rows:[
  {date:"2026-12-02",name:"A",valor:10,dateAssumed:true},
  {date:"2026-12-02",name:"B",valor:20,source:"retiradas"},
  {date:"2026-12-02",name:"C",valor:null}
 ],pendingDocuments:[{name:"cupom.pdf"}]});
 assert.equal(r.total,0);assert.equal(r.unresolved.length,3);assert.equal(r.complete,false);
});

test("só exibe confirmação azul real e mantém parcelas distintas",()=>{
 const due="2026-12-02",doc="NF 189";
 const paid={status:"pago",source:"financeiro_lancamentos",id:42,name:"Fornecedor A",date:due,vencimento:due,valor:150,documento:doc};
 const action={id:"same",status:"pendente",acao:"baixar_financeiro",dados:{registro_id:42,favorecido:"Fornecedor A",documento:doc,data:due,vencimento:due,valor:150}};
 const other={...action,id:"other",dados:{...action.dados,registro_id:43,vencimento:"2026-12-09"}};
 const creation={...other,id:"creation",acao:"criar_financeiro"};
 const historic={...other,id:"outside",dados:{...other.dados,data:"2026-11-30"}};
 const result={query,complete:true,rows:[paid],
   pendingDocuments:[{name:"Folha de Pagamento comp 11.2026.pdf"},{name:"receipt.pdf"}],
   pendingConfirmations:unconfirmedPaymentActions([action,other,creation,historic,{...other,status:"confirmada"}],[paid],query)};
 assert.deepEqual(result.pendingConfirmations.map(x=>x.id),["other"]);
 assert.equal(buildPaymentReport(result).total,15000);
 const report=renderPaymentReport(result);
 assert.match(report,/Aguardando confirmação pelo texto azul/);
 assert.doesNotMatch(report,/Pendências de conferência|Folha de Pagamento|receipt\.pdf/);
 assert.doesNotMatch(renderPaymentReport({...result,pendingConfirmations:[]}),/Aguardando confirmação/);
});
