import test from "node:test";
import assert from "node:assert/strict";
import {ordersInMessage,ordersInPdf,orderProposals} from "../lib/os-memory.mjs";

test("normaliza número da OS e ignora consultas e exclusões",()=>{
 assert.deepEqual(ordersInMessage("Registrei a OS 5388, cliente Sueños Fertilidade"),[{numero:"005388",cliente:"Sueños Fertilidade"}]);
 assert.deepEqual(ordersInMessage("Qual a situação da OS 5388?"),[]);
 assert.deepEqual(ordersInMessage("Excluir a OS 005388"),[]);
});
test("lê linha de produção e registro PDF multilinha, sem duplicar número",()=>{
 const text=["005388    Sueños Fertilidade    Caixa 29×24×24    12/01/2027 ter    300    R$ 3.279,00",
  "Registro 2","OS: 005387","Cliente: Ótica e Relojoaria J.A.","Produto: Embalagem Duplex","Entrega Prevista: A apurar",
  "Valor Base: R$ 5.970,00"].join("\n");
 assert.deepEqual(ordersInPdf(text).map(row=>[row.numero,row.valor]).sort(),[["005387",5970],["005388",3279]]);
 const rows=orderProposals("Registrei a OS 5388",[{mimeType:"application/pdf",filename:"Produção e OS.pdf",documentText:text,storagePath:"user/chat/lista.pdf",storageBucket:"arthur-anexos"}],true);
 assert.equal(rows.length,2);
 assert.equal(rows.find(row=>row.numero==="005388").caminho,"user/chat/lista.pdf");
});
