import test from 'node:test';
import assert from 'node:assert/strict';
import {currentPaymentStatus,paymentStatusTerms} from '../lib/financial-confirmed-status.js';
const db=rows=>({from(){return {select(){return this},or(){return this},in(){return this},neq(){return this},async limit(){return {data:rows,count:rows.length}},order(){return this}}}});
test('pagamento confirmado aparece junto das parcelas abertas',async()=>{
 const answer=await currentPaymentStatus(db([
 {id:1,favorecido:'Micaty',documento:'1391',vencimento:'2026-12-15',valor:613.30,status:'pago',data_movimento:'2026-12-22'},
 {id:2,favorecido:'Micaty',documento:'1391',vencimento:'2026-12-22',valor:613.30,status:'aberto'}
 ]),'Mycaty está pago?',['mycaty']);
 assert.match(answer,/Pago em 22\/12\/2026/);assert.match(answer,/Em aberto/);
});
test('não intercepta pedido de baixa',async()=>assert.equal(await currentPaymentStatus(db([]),'paguei Mycaty',['mycaty']),null));
test('ignora termos genéricos',()=>assert.deepEqual(paymentStatusTerms(['pago','financeiro','mycaty']),['mycaty']));
