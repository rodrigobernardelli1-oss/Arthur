import {financialReportIntent} from "../../../lib/financial-report-intent.mjs";
import {initScan,advanceScan,scanOrigin} from "../../../lib/scan-export.js";
import {chatCommand} from "../../../lib/slash-commands.js";
import { createClient } from "@supabase/supabase-js";
import { waitUntil } from "@vercel/functions";
import { POST as answer } from "../agente/route";
import { storePdfReport } from "../../../lib/pdf-report-storage.js";
import { POST as generateImage } from "../gerar-imagem/route";

export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply = (status, data) => Response.json(data, {status,headers:{"Cache-Control":"no-store"}});
async function session(request) {
  const token=request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if(!token || !url || !key) return null;
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+token}}});
  const {data,error}=await db.auth.getUser(token);
  return error || !data.user ? null : {db,user:data.user.id,token};
}
async function run(ctx,id) {
  const {db,user,token}=ctx;
  const {data:job,error}=await db.from("arthur_chat_jobs").update({status:"running",iniciado_em:new Date().toISOString(),atualizado_em:new Date().toISOString()})
    .eq("id",id).eq("usuario_id",user).eq("status","queued").select("payload").maybeSingle();
  if(error || !job) return;
  const controller=new AbortController();
  let checking=false;
  const check=async()=>{
    if(checking)return;
    checking=true;
    try {
      const {data:row}=await db.from("arthur_chat_jobs").select("status").eq("id",id).eq("usuario_id",user).maybeSingle();
      if(row?.status!=="running") controller.abort();
      else await db.from("arthur_chat_jobs").update({atualizado_em:new Date().toISOString()}).eq("id",id).eq("usuario_id",user).eq("status","running");
    } catch {} finally {checking=false;}
  };
  const timer=setInterval(()=>void check(),15000);
  try {
    const payload=job.payload;
    const ownedPath=path=>typeof path==="string"&&path.startsWith(user+"/")&&!path.includes("..")&&!path.includes(String.fromCharCode(92));
    if(payload.messageStoragePath){
      const path=payload.messageStoragePath;
      if(!ownedPath(path))throw new Error("Texto indisponível.");
      const {data:stored,error:readError}=await db.storage.from("arthur-anexos").download(path);
      if(readError||!stored)throw new Error("Não consegui recuperar o texto completo.");
      payload.message=await stored.text();
      delete payload.messageStoragePath;
    }
    const files=(Array.isArray(payload.attachments)?payload.attachments:[])
      .filter(file=>ownedPath(file?.storagePath)&&["arthur-anexos","arthur-arte"].includes(file.storageBucket))
      .map(({filename,mimeType,storagePath,storageBucket})=>({filename,mimeType,storagePath,storageBucket}));
    let metadata=files.length?files:null;
    if(typeof payload.replyRequestId==="string"&&payload.replyRequestId){
      const {data:original}=await db.from("arthur_mensagens").select("conteudo")
        .eq("usuario_id",user).eq("conversa_id",payload.conversationId)
        .eq("request_id",payload.replyRequestId).eq("papel","assistant").maybeSingle();
      if(original)metadata={tipo:"resposta_vinculada",resposta:{requestId:payload.replyRequestId,
        preview:String(original.conteudo).replace(/\s+/g," ").slice(0,160)},arquivos:files};
    }
    const {error:archiveError}=await db.from("arthur_mensagens").upsert({
      usuario_id:user,conversa_id:payload.conversationId,request_id:id,papel:"user",conteudo:payload.message,anexo:metadata
    },{onConflict:"request_id,papel",ignoreDuplicates:true});
    if(archiveError)throw new Error("Não consegui guardar a mensagem antes de iniciar.");
    if(job.payload.outputMode==="image"){
      const imageResponse=await generateImage(new Request("http://localhost/api/gerar-imagem",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({prompt:job.payload.message}),signal:controller.signal}));
      const image=await imageResponse.json();
      if(!imageResponse.ok || !image.image)throw new Error(image.error||"Não consegui gerar a imagem.");
      const path=`${user}/${job.payload.conversationId}/${id}-imagem.png`;
      const {error:uploadError}=await db.storage.from("arthur-anexos").upload(path,Buffer.from(image.image,"base64"),{contentType:"image/png",upsert:false});
      if(uploadError)throw new Error("Não consegui guardar a imagem gerada.");
      const {data:current}=await db.from("arthur_chat_jobs").select("status").eq("id",id).maybeSingle();
      if(current?.status!=="running")return;
      const {error:saveError}=await db.from("arthur_mensagens").upsert({usuario_id:user,conversa_id:job.payload.conversationId,request_id:id,papel:"assistant",conteudo:"Imagem gerada.",anexo:{filename:"imagem.png",mimeType:"image/png",storagePath:path,storageBucket:"arthur-anexos"}},{onConflict:"request_id,papel",ignoreDuplicates:true});
      if(saveError)throw new Error("Não consegui salvar a imagem no chat.");
      await db.from("arthur_chat_jobs").update({status:"complete",progresso:"Concluído",atualizado_em:new Date().toISOString()}).eq("id",id).eq("status","running");
      return;
    }
    const req=new Request("http://localhost/api/agente",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",Authorization:"Bearer "+token},body:JSON.stringify({...job.payload,jobId:id}),signal:controller.signal});
    // O fluxo permite registrar cada etapa enquanto a consulta está em execução.
    req.headers.set("accept","text/event-stream");
    const response=await answer(req);
    const reader=response.body.getReader(), decoder=new TextDecoder();
    let buffer="",final=null;
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      buffer+=decoder.decode(value,{stream:true});
      let end;
      while((end=buffer.indexOf("\n\n"))>=0){
        const event=buffer.slice(0,end);buffer=buffer.slice(end+2);
        if(!event.startsWith("data: "))continue;
        let parsed;try{parsed=JSON.parse(event.slice(6));}catch{continue;}
        if(parsed.type==="progress") await db.from("arthur_chat_jobs").update({progresso:String(parsed.message).slice(0,250),atualizado_em:new Date().toISOString()}).eq("id",id).eq("status","running");
        if(parsed.type==="done")final=parsed;
      }
    }
    if(!final || !final.ok || final.payload?.error) throw new Error(final?.payload?.error || "A consulta não foi concluída.");
    const inferred=financialReportIntent(job.payload.message,job.payload.history||[],new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()),job.payload.folder);
    if(job.payload.outputMode==="pdf" || inferred?.pdf) {
      const {data:current}=await db.from("arthur_chat_jobs").select("status").eq("id",id).maybeSingle();
      if(current?.status!=="running")return;
      if(!final.payload.answer || final.payload.historySaved===false)throw new Error("A resposta não foi salva para gerar o PDF.");
      await storePdfReport(db,user,job.payload.conversationId,id,final.payload.answer,job.payload.message);
    }
    await db.from("arthur_chat_jobs").update({status:"complete",resultado:final.payload,progresso:"Concluído",atualizado_em:new Date().toISOString()}).eq("id",id).eq("status","running");
  } catch(e) {
    if(!controller.signal.aborted) await db.from("arthur_chat_jobs").update({status:"error",erro:String(e.message||"Falha na consulta").slice(0,500),atualizado_em:new Date().toISOString()}).eq("id",id).eq("status","running");
  } finally {clearInterval(timer);}
}
export async function POST(request) {
  const ctx=await session(request);if(!ctx)return reply(401,{error:"Entre novamente no Arthur."});
  let body;try{body=await request.json();}catch{return reply(400,{error:"Solicitação inválida."});}
  const {id,action,payload}=body;
  if(!uuid.test(id||""))return reply(400,{error:"Identificador inválido."});
  if(action==="cancel"){
    const {error}=await ctx.db.from("arthur_chat_jobs").update({status:"cancelled",progresso:"Pausado",atualizado_em:new Date().toISOString()}).eq("id",id).eq("usuario_id",ctx.user).in("status",["queued","running"]);
    return error?reply(500,{error:"Não consegui pausar."}):reply(200,{ok:true});
  }
  if(action==="expire"){
    const {data:job}=await ctx.db.from("arthur_chat_jobs").select("atualizado_em,status").eq("id",id).eq("usuario_id",ctx.user).maybeSingle();
    if(job && ["queued","running"].includes(job.status) && Date.now()-Date.parse(job.atualizado_em)>330000){
      await ctx.db.from("arthur_chat_jobs").update({status:"error",erro:"A execução foi interrompida pelo servidor. Envie a mensagem novamente. A varredura salva pode ser retomada.",atualizado_em:new Date().toISOString()})
        .eq("id",id).eq("usuario_id",ctx.user).eq("status",job.status).eq("atualizado_em",job.atualizado_em);
    }
    return reply(200,{ok:true});
  }
  if(action==="resume"){
    const {data}=await ctx.db.from("arthur_chat_jobs").select("id,status").eq("id",id).eq("usuario_id",ctx.user).maybeSingle();
    if(data?.status==="queued")waitUntil(run(ctx,id));
    return reply(200,{ok:true});
  }
  if(!payload || !uuid.test(payload.conversationId||"") || typeof payload.message!=="string" || !payload.message.trim() || (payload.attachments?.length||0)>10) return reply(400,{error:"Solicitação inválida."});
  const {data:chat}=await ctx.db.from("arthur_conversas").select("id").eq("id",payload.conversationId).eq("usuario_id",ctx.user).maybeSingle();
  if(!chat)return reply(404,{error:"Conversa não encontrada."});
  const {error}=await ctx.db.from("arthur_chat_jobs").insert({id,usuario_id:ctx.user,conversa_id:payload.conversationId,payload:{...payload,requestId:id}});
  if(error && error.code!=="23505")return reply(500,{error:"Não consegui iniciar a consulta. Verifique a atualização do banco."});
  if(chatCommand(payload.message).command==="varredura"){
    const origin=scanOrigin(request);
    waitUntil((async()=>{
      await initScan(ctx.db,ctx.user,id,payload.message);
      await advanceScan(ctx,id,origin);
    })().catch(()=>{}));
  }
  waitUntil(run(ctx,id));
  return reply(202,{id});
}

