import test from "node:test";
import assert from "node:assert/strict";
import {noticeDetails,paymentNotice,mergeConfirmedPayments,memoryStatus} from "../lib/confirmed-payment-memory.mjs";
import {renderPaymentReport} from "../lib/payment-report.mjs";

test("pagamento afirmativo é aceito; consultas e compromissos não são baixas",()=>{
  for(const s of ["Paguei o imposto simples nacional","Simples nacional pago","ontem eu paguei Reni férias","vou passar oque paguei hoje:\npagamentos do 13°"])
    assert.equal(paymentNotice(s),true,s);
  for(const s of ["o que paguei ontem","me passe a lista do que paguei","não paguei o imposto","vou pagar o décimo amanhã","Pago no Mercado Pago?","Mercado Pago","pago agendado","/varredura o que paguei"])
    assert.equal(paymentNotice(s),false,s);
  assert.deepEqual(noticeDetails("paguei parcialmente a Micaty R$ 40,00 em 23/12/2026","2026-12-23"),{
    favorecido:"Micaty",efetivado_em:"2026-12-23",valor:40,banco:null,parcial:true,documento:null
  });
  assert.equal(noticeDetails("Paguei o imposto simples nacional",null).favorecido,"Simples Nacional");
  assert.equal(noticeDetails("Paguei o imposto simples nacional",null).efetivado_em,null);
});

test("memória entra no total e não duplica baixa financeira espelhada",()=>{
  const ledger=[{id:9,source:"financeiro_lancamentos",date:"2026-12-21",valor:8834.34,name:"Simples Nacional",status:"pago"}];
  const facts=[
    {id:20,financeiro_id:9,favorecido:"Simples Nacional",efetivado_em:"2026-12-21",valor:8834.34},
    {id:21,favorecido:"Funcionário A",efetivado_em:"2026-12-23",valor:100},
    {id:22,favorecido:"Frete informado",efetivado_em:null,valor:null}
  ];
  const rows=mergeConfirmedPayments(ledger,facts);
  assert.equal(rows.length,2);
  const result=renderPaymentReport({query:{from:"2026-12-21",to:"2026-12-23"},rows,confirmedMemory:facts,complete:true});
  assert.match(result,/8\.934,34/);
  assert.match(result,/Pago · confirmado no chat/);
  assert.match(result,/Frete informado.*Data não informada.*Valor não informado/);
  assert.match(memoryStatus([facts[2]]),/Pago.*data de pagamento não informada/);
});

test("duas parcelas com o mesmo valor e documentos diferentes permanecem distintas",()=>{
  const a={favorecido:"Fornecedor",efetivado_em:"2026-12-23",valor:60,documento:"1-2",id:1};
  const b={...a,documento:"1-3",id:2};
  assert.equal(mergeConfirmedPayments([], [a,b,{...b,id:3}]).length,2);
});

test("reconhece confirmação que aponta para comprovante sem inventar favorecido",()=>{
 const text="Este já foi pago em dinheiro\nAbastecimento da Fiorino";
 assert.equal(paymentNotice(text),true);
 assert.equal(noticeDetails(text,null),null);
 assert.equal(paymentNotice("Este ainda não foi pago"),false);
});
