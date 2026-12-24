import test from "node:test";
import assert from "node:assert/strict";
import {extractFinancialDocuments,validExtraction} from "../lib/financial-document-extraction.mjs";
import {fixtureTitles,fixturePdf,runFinancialDiagnostics} from "../lib/financial-diagnostics.mjs";
const extraction=r=>({tipo:"comprovante",confirmado:true,favorecido:r.favorecido,vencimento:r.vencimento,
 data_pagamento:"2026-12-23",valor:r.valor.toFixed(2),documento:r.documento,transacao_id:"TESTE-"+r.id,banco:"TESTE"});
test("cinco PDFs sintéticos são válidos e datas inválidas não são aceitas",()=>{
 for(const r of fixtureTitles)assert.match(Buffer.from(fixturePdf(r).data,"base64").toString(),/^%PDF-1.4/);
 assert.equal(validExtraction({...extraction(fixtureTitles[0]),data_pagamento:"2026-02-31"}).data_pagamento,null);
 assert.equal(validExtraction({...extraction(fixtureTitles[0]),tipo:"boleto"}).confirmado,false);
});
test("cinco arquivos preservam ordem e usam reserva em falha de cota",async()=>{
 let n=0;const fetcher=async(url,opts)=>{
  if(url.includes("openai"))return {ok:false,status:429};
  const r=fixtureTitles[n++];return {ok:true,json:async()=>({modelVersion:"gemini-test",candidates:[{content:{parts:[{text:JSON.stringify(extraction(r))}]}}]})};
 };
 const files=fixtureTitles.map(fixturePdf);
 const r=await extractFinancialDocuments(files,{keys:{openai:["a"],gemini:["b"]},models:{openai:"o",gemini:"g"},fetcher});
 assert.equal(r.length,5);assert.ok(r.every(x=>x.provider==="gemini"&&x.attempts[0].status===429));
});
test("diagnóstico registra modelo, ferramenta e cinco títulos em cada modo",async()=>{
 
 const fetcher=async(url,opts)=>{
  const body=JSON.parse(opts.body),open=url.includes("openai");
  if(body.text?.format || body.generationConfig?.responseMimeType){
   const encoded=open?body.input[0].content[1].file_data.split(",")[1]:body.contents[0].parts[1].inlineData.data;
   const id=Number(Buffer.from(encoded,"base64").toString().match(/TESTE-(\d)/)[1]);
   const e=extraction(fixtureTitles[id-1]);
   return {ok:true,json:async()=>open?{model:"gpt-test",output:[{content:[{type:"output_text",text:JSON.stringify(e)}]}]}:
    {modelVersion:"gemini-test",candidates:[{content:{parts:[{text:JSON.stringify(e)}]}}]}};
  }
  const prompt=open?body.input:body.contents[0].parts[0].text;
  const calls=fixtureTitles.map(r=>({name:"consultar_dados",args:{source:"financeiro_lancamentos",query:r.favorecido,date_from:r.vencimento}}));
  if(body.tools)return {ok:true,json:async()=>open?{model:"gpt-test",output:calls.map(c=>({type:"function_call",name:c.name,arguments:JSON.stringify(c.args)}))}:
   {modelVersion:"gemini-test",candidates:[{content:{parts:calls.map(c=>({functionCall:c}))}}]}};
  const text=fixtureTitles.map(r=>r.favorecido+" "+r.vencimento+" R$ "+r.valor.toLocaleString("pt-BR",{minimumFractionDigits:2})+" aberto").join("\n");
  return {ok:true,json:async()=>open?{model:"gpt-test",output:[{content:[{type:"output_text",text}]}]}:{modelVersion:"gemini-test",candidates:[{content:{parts:[{text}]}}]}};
 };
 const results=await runFinancialDiagnostics({keys:{openai:["a"],gemini:["b"]},models:{openai:"o",gemini:"g"},fetcher});
 assert.ok(results.every(r=>r.cinco_titulos&&r.formato_completo&&r.ferramentas.length===5));
 assert.equal(results[2].provedor,"openai");assert.equal(results[0].modelo_efetivo,"gpt-test");
});
