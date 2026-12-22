import test from "node:test";
import assert from "node:assert/strict";
import {reviewPaymentDocuments} from "../lib/payment-document-review.js";
test("preserva anexos sem acesso e lê comprovante privado válido",async()=>{
 const original=process.env.OPENAI_API_KEY,originalFetch=globalThis.fetch;
 process.env.OPENAI_API_KEY="test";
 globalThis.fetch=async()=>({ok:true,json:async()=>({output:[{content:[{type:"output_text",text:JSON.stringify({tipo:"cupom",pagamento_confirmado:true,data_pagamento:"2026-12-01",favorecido:"Posto",documento:"123",valor:"150.00",forma:"Pix",observacao:null})}]}]})});
 try {
  const result={pendingDocuments:[
   {name:"cupom.pdf",storagePath:"user/cupom.pdf",storageBucket:"arthur-anexos",mimeType:"application/pdf"},
   {name:"outro.pdf",storagePath:"outro/arquivo.pdf",storageBucket:"arthur-anexos",mimeType:"application/pdf"}
  ]};
  const db={storage:{from:()=>({download:async()=>({data:new Blob(["pdf"]),error:null})})}};
  await reviewPaymentDocuments(db,"user",result);
  assert.equal(result.reviewedDocuments.length,1);
  assert.equal(result.pendingDocuments.length,1);
  assert.equal(result.reviewedDocuments[0].extraction.valor,"150.00");
 }finally{globalThis.fetch=originalFetch;if(original===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=original;}
});
