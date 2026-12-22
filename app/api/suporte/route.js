import {waitUntil} from "@vercel/functions";
import {notifySupport} from "../../../lib/support-push";
import {supportSession,fail,ok,validId,threadFor,ownThread,SUPPORT_EMAIL} from "../../../lib/support-server";
import {randomUUID} from "node:crypto";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const C="arthur_suporte_conversas",M="arthur_suporte_mensagens",P="arthur_suporte_presenca",bucket="arthur-anexos";
function checked(result){if(result.error)throw result.error;return result.data;}
export async function POST(req){
 try{
  const ctx=await supportSession(req);if(!ctx)return fail("Entre novamente no Arthur.",401);
  const {db,user,staff}=ctx,b=await req.json(),now=new Date().toISOString();
  if(b.action==="open"){
   if(!staff){const thread=await ownThread(ctx);return ok({staff,threads:[thread]});}
   const threads=checked(await db.from(C).select("*").order("criado_em",{ascending:false})).filter(t=>t.usuario_id!==user.id);
   return ok({staff,threads});
  }
  if(b.action==="unread"){
   const threads=staff?checked(await db.from(C).select("id,nome,usuario_id").neq("usuario_id",user.id)): [await ownThread(ctx)];
   const ids=threads.map(t=>t.id);
   if(!ids.length)return ok({count:0,latest:null});
   const origin=staff?"usuario":"suporte";
   const result=await db.from(M).select("id,conversa_id,texto,arquivos,criado_em",{count:"exact"}).in("conversa_id",ids).eq("origem",origin).is("visto_em",null).order("criado_em",{ascending:false}).order("id",{ascending:false}).limit(1);
   const rows=checked(result);
   const latest=rows[0]||null;
   if(latest)latest.nome=staff?(threads.find(t=>t.id===latest.conversa_id)?.nome||"Usuário"):"Suporte Arthur";
   return ok({count:result.count||0,latest});
  }
  if(b.action==="presence"){
   checked(await db.from(P).upsert({usuario_id:user.id,visto_em:now,suporte:staff,digitando_ate:b.typing?new Date(Date.now()+8000).toISOString():null}));
   return ok({done:true});
  }
  if(b.action==="history"&&staff){
   const list=checked(await db.from("arthur_conversas").select("id,titulo,pasta,usuario_id,atualizado_em").order("atualizado_em",{ascending:false}).limit(500));
   return ok({conversations:list});
  }
  if(b.action==="history_messages"&&staff&&validId(b.id)){
   const messages=checked(await db.from("arthur_mensagens").select("id,papel,conteudo,criado_em").eq("conversa_id",b.id).order("criado_em").limit(1000));
   return ok({messages});
  }
  const thread=await threadFor(ctx,b.thread);if(!thread)return fail("Conversa não encontrada.",404);
  if(b.action==="read"){
   const other=staff?"usuario":"suporte";
   checked(await db.from(M).update({entregue_em:now}).eq("conversa_id",thread.id).eq("origem",other).is("entregue_em",null));
   if(b.visible)checked(await db.from(M).update({visto_em:now}).eq("conversa_id",thread.id).eq("origem",other).is("visto_em",null));
   const messages=checked(await db.from(M).select("*").eq("conversa_id",thread.id).order("criado_em",{ascending:false}).order("id",{ascending:false}).limit(1000)).reverse();
   const favorites=checked(await db.from("arthur_suporte_favoritos").select("mensagem_id").eq("usuario_id",user.id));
   const messageIds=new Set(messages.map(m=>m.id));
   let presence;
   if(staff)presence=checked(await db.from(P).select("visto_em,digitando_ate").eq("usuario_id",thread.usuario_id).maybeSingle());
   else presence=checked(await db.from(P).select("visto_em,digitando_ate").eq("suporte",true).order("visto_em",{ascending:false}).limit(1).maybeSingle());
   return ok({messages,favorites:favorites.map(f=>f.mensagem_id).filter(id=>messageIds.has(id)),presence:presence||null});
  }
  if(b.action==="favorite"&&validId(b.id)){
   const item=checked(await db.from(M).select("id").eq("id",b.id).eq("conversa_id",thread.id).maybeSingle());
   if(!item)return fail("Mensagem não encontrada.",404);
   const q=db.from("arthur_suporte_favoritos");
   if(b.enabled===true)checked(await q.upsert({usuario_id:user.id,mensagem_id:item.id}));
   else checked(await q.delete().eq("usuario_id",user.id).eq("mensagem_id",item.id));
   return ok({done:true});
  }
  if(b.action==="upload"){
   if(!Array.isArray(b.files)||b.files.length>10)return fail("Até 10 arquivos.");
   const uploads=[];
   for(const f of b.files){
    if(typeof f.name!=="string"||!Number.isFinite(f.size)||f.size<0||f.size>15*1024*1024)return fail("Cada arquivo pode ter até 15 MB.");
    const name=f.name.replace(/[^\p{L}\p{N}._-]/gu,"_").slice(-120)||"arquivo";
    const path="suporte/"+thread.id+"/"+randomUUID()+"-"+name;
    const signed=checked(await db.storage.from(bucket).createSignedUploadUrl(path));
    uploads.push({path,token:signed.token,name:f.name.slice(0,150),type:String(f.type||"application/octet-stream").slice(0,100),size:f.size});
   }
   return ok({uploads});
  }
  if(b.action==="download"){
   if(typeof b.path!=="string"||!b.path.startsWith("suporte/"+thread.id+"/")||b.path.includes(".."))return fail("Arquivo inválido.");
   const signed=checked(await db.storage.from(bucket).createSignedUrl(b.path,3600));return ok({url:signed.signedUrl});
  }
  if(b.action==="send"){
   const text=String(b.text||"").trim().slice(0,10000);
   const files=Array.isArray(b.files)?b.files.slice(0,10).filter(f=>typeof f.path==="string"&&f.path.startsWith("suporte/"+thread.id+"/")&&!f.path.includes("..")).map(f=>({path:f.path,name:String(f.name||"Arquivo").slice(0,150),type:String(f.type||"").slice(0,100)})):[];
   if(!text&&!files.length)return fail("Escreva uma mensagem ou anexe um arquivo.");
   const tipo=!staff&&b.tipo==="melhoria"?"melhoria":"mensagem";
   let reply=null;
   if(b.replyTo){
    if(!validId(b.replyTo))return fail("Resposta inválida.");
    const target=checked(await db.from(M).select("id").eq("id",b.replyTo).eq("conversa_id",thread.id).maybeSingle());
    if(!target)return fail("Mensagem original não encontrada.",404);
    reply=target.id;
   }
   const message=checked(await db.from(M).insert({conversa_id:thread.id,autor_id:user.id,origem:staff?"suporte":"usuario",tipo,texto:text,arquivos:files,resposta_a:reply}).select("*").single());
   waitUntil(notifySupport(db,thread,staff));
   return ok({message});
  }
  if(b.action==="resolve"&&staff&&validId(b.id)&&["feita","aprovada"].includes(b.status)){
   const item=checked(await db.from(M).select("*").eq("id",b.id).eq("conversa_id",thread.id).eq("tipo","melhoria").maybeSingle());
   if(!item)return fail("Pedido não encontrado.",404);
   if(item.situacao!=="aberta")return fail("Este pedido já foi concluído.",409);
   const changed=checked(await db.from(M).update({situacao:b.status}).eq("id",item.id).eq("situacao","aberta").select("id"));
   if(!changed.length)return fail("Pedido já atualizado.",409);
   checked(await db.from(M).insert({conversa_id:thread.id,autor_id:user.id,origem:"suporte",texto:(b.status==="feita"?"✅ Melhoria implementada":"✅ Melhoria aprovada")+" pelo suporte.\n\n"+item.texto}));
   waitUntil(notifySupport(db,thread,true));
   return ok({done:true});
  }
  return fail("Ação inválida.");
 }catch(e){return fail(e?.code==="42P01"?"A estrutura do suporte ainda precisa ser instalada no Supabase.":"Não foi possível concluir a operação de suporte.",503);}
}
