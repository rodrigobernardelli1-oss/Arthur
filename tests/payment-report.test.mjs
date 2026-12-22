import test from "node:test";
import assert from "node:assert/strict";
import {cents,buildPaymentReport,renderPaymentReport} from "../lib/payment-report.mjs";
const query={from:"2026-12-01",to:"2026-12-19",mode:"paid"};
test("valores em centavos e limites",()=>{
 assert.equal(cents("R$ 1.952,45"),195245);
 assert.equal(cents("12.30"),1230);
 assert.equal(cents(null),null);
 assert.equal(cents("a apurar"),null);
});
test("semanas, datas e somas sem duplicar comprovantes e cadastros",()=>{
 const row={date:"2026-12-01",name:"Posto A",documento:"NFC 123",valor:"150.00",source:"financeiro_lancamentos",forma_pagamento:"Pix"};
 const result={query,complete:true,rows:[row,{...row,source:"contas_pagar"},{...row,documento:"NFC 124",valor:"149.00"},{...row,date:"2026-12-05",documento:"NFC 125",valor:"0.10"},{...row,date:"2026-12-20"}],mentions:[{text:"Pago Posto A",date:"2026-12-01"}],undated:[],pendingDocuments:[]};
 const r=buildPaymentReport(result);
 assert.equal(r.total,29910);assert.equal(r.rows.length,3);assert.equal(r.groups.size,2);
 assert.match(renderPaymentReport(result),/299,10/);
 assert.match(renderPaymentReport(result),/Relatos e referências/);
});
test("não soma datas assumidas, retiradas e documentos pendentes",()=>{
 const r=buildPaymentReport({query,complete:false,rows:[
  {date:"2026-12-02",name:"A",valor:10,dateAssumed:true},
  {date:"2026-12-02",name:"B",valor:20,source:"retiradas"},
  {date:"2026-12-02",name:"C",valor:null}
 ],pendingDocuments:[{name:"cupom.pdf"}]});
 assert.equal(r.total,0);assert.equal(r.unresolved.length,4);assert.equal(r.complete,false);
});
