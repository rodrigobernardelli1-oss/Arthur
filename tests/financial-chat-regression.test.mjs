import test from "node:test";
import assert from "node:assert/strict";
import {paymentIdentity,matchPaymentTitles,describePaymentTitle} from "../lib/payment-title-identity.mjs";
import {formatAnswerPresentation} from "../lib/answer-presentation.js";
const rows=[
 {id:1,favorecido:"JB Facas",descricao:"JB Facas",vencimento:"2026-12-18",valor:450,status:"aberto"},
 {id:2,favorecido:"JB Facas",descricao:"JB Facas",vencimento:"2026-12-23",valor:450,status:"aberto"},
 {id:3,favorecido:"Ateliê Fabiana",descricao:"Ateliê Fabiana",vencimento:"2026-12-20",valor:1952.45,status:"pago"}
];
test("nome e vencimento distinguem parcelas sem ID",()=>{
 const q=paymentIdentity("paguei JB Facas vencimento 18/12/2026 via Pix Nubank R$ 450,00");
 assert.deepEqual(matchPaymentTitles(rows,q).map(r=>r.id),[1]);
 assert.equal(q.dateISO,"2026-12-18");
});
test("nome com grafia próxima e acentos",()=>{
 assert.deepEqual(matchPaymentTitles(rows,paymentIdentity("paguei Atelie Fabianaa vencimento 20/12/2026")).map(r=>r.id),[3]);
});
test("data de pagamento não vira vencimento",()=>{
 const q=paymentIdentity("paguei JB Facas em 24/12/2026");
 assert.equal(q.paymentDate,"2026-12-24");assert.equal(q.dateISO,null);
 assert.equal(matchPaymentTitles(rows,q).length,2);
});
test("ambiguidade e valor parcial não produzem correspondência falsa",()=>{
 assert.equal(matchPaymentTitles(rows,paymentIdentity("paguei JB Facas")).length,2);
 assert.equal(matchPaymentTitles(rows,paymentIdentity("paguei parcialmente JB Facas R$ 100,00")).length,0);
});
test("reenvio de título pago mantém o status para bloquear nova baixa",()=>{
 const found=matchPaymentTitles(rows,paymentIdentity("paguei Ateliê Fabiana vencimento 20/12/2026"));
 assert.equal(found[0].status,"pago");assert.match(describePaymentTitle(found[0]),/20\/12\/2026/);
});
test("CSV financeiro com cabeçalho vira tabela legível",()=>{
 const s=formatAnswerPresentation("Fornecedor;Vencimento;Valor;Status\nJB Facas;18/12/2026;R$ 450,00;Pago\nFabiana;20/12/2026;R$ 1.952,45;Aberto");
 assert.match(s,/\| Fornecedor \| Vencimento \| Valor \| Status \|/);
 assert.match(s,/\| JB Facas \| 18\/12\/2026 \| R\$ 450,00 \| Pago \|/);
});
test("texto livre e observações permanecem intactos",()=>{
 const s="**Ateliês**\n\nFabiana · R$ 1.952,45";
 assert.match(formatAnswerPresentation(s),/Fabiana · R\$ 1.952,45/);
});
