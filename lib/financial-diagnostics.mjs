import {extractFinancialDocuments,providerKeys,financialModels} from "./financial-document-extraction.mjs";
import {paymentIdentity,matchPaymentTitles} from "./payment-title-identity.mjs";
import {formatAnswerPresentation} from "./answer-presentation.js";

export const fixtureTitles=[
 {id:1,favorecido:"Fornecedor Alfa",descricao:"Fornecedor Alfa",documento:"101",vencimento:"2026-12-18",valor:450,status:"aberto"},
 {id:2,favorecido:"Fornecedor Beta",descricao:"Fornecedor Beta",documento:"102",vencimento:"2026-12-19",valor:320,status:"aberto"},
 {id:3,favorecido:"Atelie Gama",descricao:"Atelie Gama",documento:"103",vencimento:"2026-12-20",valor:180,status:"aberto"},
 {id:4,favorecido:"Fornecedor Delta",descricao:"Fornecedor Delta",documento:"104",vencimento:"2026-12-21",valor:760,status:"aberto"},
 {id:5,favorecido:"Fornecedor Epsilon",descricao:"Fornecedor Epsilon",documento:"105",vencimento:"2026-12-22",valor:90,status:"aberto"}
];
// PDF sintético, sem dados reais, com texto selecionável.
export function fixturePdf(row){
 const text="BT /F1 12 Tf 40 760 Td "+[
  "COMPROVANTE DE PAGAMENTO - TESTE SEM VALOR FISCAL",
  "Favorecido: "+row.favorecido,"Documento: "+row.documento,"Vencimento: "+row.vencimento,
  "Pagamento efetivado em: 2026-12-23","Valor pago: "+row.valor.toFixed(2),"Banco: TESTE","Transacao: TESTE-"+row.id
 ].map((s,i)=>(i?"0 -18 Td ":"")+"("+s.replace(/[()\\]/g,"\\$&")+") Tj").join(" ")+" ET";
 const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
  "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>","<< /Length "+Buffer.byteLength(text)+" >>\nstream\n"+text+"\nendstream"];
 let pdf="%PDF-1.4\n",offsets=[0];
 for(let i=0;i<objects.length;i++){offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+" 0 obj\n"+objects[i]+"\nendobj\n";}
 const xref=Buffer.byteLength(pdf);pdf+="xref\n0 6\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+
  "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF";
 return {filename:"teste-"+row.id+".pdf",mimeType:"application/pdf",data:Buffer.from(pdf).toString("base64")};
}
const tool={name:"consultar_dados",description:"Consulta títulos por nome e vencimento.",parameters:{type:"object",properties:{
 source:{type:"string",enum:["financeiro_lancamentos"]},query:{type:"string"},date_from:{type:"string"},date_to:{type:"string"}
},required:["source","query"],additionalProperties:false}};
function execute(args){
 const q=paymentIdentity(args.query+(args.date_from?" vencimento "+args.date_from.split("-").reverse().join("/"):""));
 return matchPaymentTitles(fixtureTitles,q).map(({id,...r})=>r);
}
function errorLabel(status){return status===429?"cota_ou_limite":status===401||status===403?"credencial_ou_permissao":status===404?"modelo_indisponivel":"http_"+status;}
async function requestModel(provider,key,model,prompt,withTool,fetcher){
 let url,headers,body;
 if(provider==="openai"){
  url="https://api.openai.com/v1/responses";headers={"Content-Type":"application/json",Authorization:"Bearer "+key};
  body={model,input:prompt,store:false,max_output_tokens:1800,...(withTool?{tools:[{type:"function",...tool,strict:false}],tool_choice:"required"}:{})};
 }else{
  url="https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent";
  headers={"Content-Type":"application/json","x-goog-api-key":key};
  body={contents:[{role:"user",parts:[{text:prompt}]}],generationConfig:{temperature:0,maxOutputTokens:1800},
   ...(withTool?{tools:[{functionDeclarations:[{...tool,parameters:{type:"object",required:tool.parameters.required,properties:Object.fromEntries(Object.entries(tool.parameters.properties).map(([k,v])=>[k,{...v,type:"STRING"}]))}}]}],
    toolConfig:{functionCallingConfig:{mode:"ANY",allowedFunctionNames:["consultar_dados"]}}}:{})};
 }
 const res=await fetcher(url,{method:"POST",headers,body:JSON.stringify(body),signal:AbortSignal.timeout(65000)});
 if(!res.ok){
  let detail={};try{detail=(await res.json())?.error||{};}catch{}
  const code=String(detail.code||detail.status||detail.type||"").replace(/[^a-zA-Z0-9_.-]/g,"").slice(0,80);
  throw Error("HTTP_"+res.status+(code?"_"+code:"")+"_"+errorLabel(res.status));
 }
 const data=await res.json();
 if(provider==="openai")return {model:data.model||model,calls:(data.output||[]).filter(x=>x.type==="function_call").map(x=>({name:x.name,args:JSON.parse(x.arguments)})),
  text:(data.output||[]).flatMap(x=>x.content||[]).filter(x=>x.type==="output_text").map(x=>x.text).join("")};
 const parts=data.candidates?.[0]?.content?.parts||[];
 return {model:data.modelVersion||model,calls:parts.filter(x=>x.functionCall).map(x=>({name:x.functionCall.name,args:x.functionCall.args})),text:parts.map(x=>x.text||"").join("")};
}
export async function runFinancialDiagnostics({keys=providerKeys(),models=financialModels(),fetcher=fetch}={}){
 const docs=fixtureTitles.map(fixturePdf);
 const modes=["gpt","gemini","automatico"];
 const normalize=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
 async function run(mode){
  const started=Date.now(),attempts=[],calls=[];
  const order=mode==="gpt"?["openai"]:mode==="gemini"?["gemini"]:["openai","gemini"];
  for(const provider of order){
   if(!keys[provider]?.length)attempts.push({provider,etapa:"credencial",error:"credencial_ausente"});
   for(const key of keys[provider]||[]){
   const attempt={provider,etapa:"leitura_documento",documentos:[],ferramentas:[]};
   try{
    const readings=await extractFinancialDocuments(docs,{preferred:provider,keys:{openai:provider==="openai"?[key]:[],gemini:provider==="gemini"?[key]:[]},models,fetcher,concurrency:1,retries:0,timeout:25000});
    const docResults=readings.map((r,i)=>({arquivo:docs[i].filename,modelo:r.model||null,provedor:r.provider||null,
      confirmado:r.extraction?.confirmado||false,correto:normalize(r.extraction?.favorecido)===normalize(fixtureTitles[i].favorecido) &&
       r.extraction?.valor===fixtureTitles[i].valor && r.extraction?.vencimento===fixtureTitles[i].vencimento &&
       r.extraction?.data_pagamento==="2026-12-23" && r.extraction?.documento===fixtureTitles[i].documento,
      tentativas:r.attempts,error:r.error||null}));
    attempt.documentos=docResults;
    const model=provider==="openai"?(process.env.OPENAI_MODEL||models.openai):(process.env.GEMINI_MODEL||models.gemini);
    const prompt="Teste controlado. Para cada título a seguir, consulte consultar_dados pelo nome e vencimento. Não invente resultados. Dados: "+
      fixtureTitles.map(r=>r.favorecido+" vencimento "+r.vencimento).join("; ");
    attempt.etapa="interpretacao_e_chamada_da_ferramenta";
    const first=await requestModel(provider,key,model,prompt,true,fetcher);
    attempt.modelo_efetivo=first.model;
    attempt.etapa="busca_dos_titulos";
    const results=first.calls.filter(c=>c.name==="consultar_dados").map(c=>{
      const rows=execute(c.args);const call={ferramenta:c.name,argumentos:c.args,retornados:rows.length};calls.push(call);attempt.ferramentas.push(call);return rows;
    });
    if(!results.length)throw Error("ferramenta_nao_chamada");
    const unique=[...new Set(results.flat().map(r=>r.documento))];
    attempt.titulos_distintos=unique.length;
    attempt.etapa="formatacao";
    const final=await requestModel(provider,key,model,"Organize os resultados verificados em português, um título por linha com nome, vencimento, valor e status. Não invente dados. Resultados: "+JSON.stringify(results),false,fetcher);
    const formatted=formatAnswerPresentation(final.text);
    const formatOk=fixtureTitles.every(r=>normalize(formatted).includes(normalize(r.favorecido)) &&
       (formatted.includes(r.vencimento)||formatted.includes(r.vencimento.split("-").reverse().join("/"))) &&
       formatted.includes(r.valor.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2}))) && /aberto|aberta/i.test(formatted);
    const complete=docResults.every(r=>r.correto&&r.confirmado)&&unique.length===5&&formatOk;
    const result={modo:mode,provedor:provider,modelo_efetivo:first.model,modelo_resposta:final.model,
      troca_automatica:mode==="automatico"&&provider!=="openai",documentos:docResults,ferramentas:calls,
      titulos_distintos:unique.length,cinco_titulos:unique.length===5,formato_completo:formatOk,resposta:formatted,
      duracao_ms:Date.now()-started,tentativas:attempts};
    if(complete||mode!=="automatico")return result;
    attempts.push({...attempt,error:"resultado_incompleto"});
   }catch(e){attempts.push({...attempt,error:String(e.message||"falha").slice(0,100)});}
   }
  }
  return {modo:mode,erro:"Nenhum provedor concluiu o teste.",troca_automatica:mode==="automatico"&&new Set(attempts.map(a=>a.provider)).size>1,
   tentativas:attempts,ferramentas:calls,duracao_ms:Date.now()-started};
 }
 const results=[];
 for(const mode of modes)results.push(await run(mode));
 return results;
}
