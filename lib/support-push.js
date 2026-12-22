import {SUPPORT_EMAIL} from "./support-server";
import {pushConfig,sendPush} from "./push-server";

// O conteúdo da conversa permanece no servidor. O push contém apenas o aviso.
let cachedStaff=null;
async function staffIds(db){
 if(cachedStaff&&cachedStaff.until>Date.now())return cachedStaff.ids;
 const ids=[];
 for(let page=1;page<=100;page++){
  const {data,error}=await db.auth.admin.listUsers({page,perPage:100});
  if(error)throw error;
  for(const u of data.users||[])if(u.email?.trim().toLowerCase()===SUPPORT_EMAIL&&u.email_confirmed_at&&u.app_metadata?.arthur_role==="suporte")ids.push(u.id);
  if((data.users||[]).length<100)break;
 }
 if(ids.length)cachedStaff={ids,until:Date.now()+60000};
 return ids;
}
export async function notifySupport(db,thread,staff){
 if(!pushConfig())return;
 try{
  const ids=staff?[thread.usuario_id]:await staffIds(db);
  if(!ids.length)return;
  const {data,error}=await db.from("arthur_push_subscriptions").select("id,subscription").in("user_id",ids).limit(5000);
  if(error)throw error;
  await Promise.allSettled((data||[]).map(async sub=>{
   try{
    await sendPush(sub.subscription,{title:"💬 Arthur · Suporte",body:"Você recebeu uma mensagem no suporte. Toque para abrir.",url:"/agente?suporte=1&thread="+encodeURIComponent(thread.id),tag:"arthur-suporte-"+thread.id});
   }catch(e){
    if([404,410].includes(e?.statusCode))await db.from("arthur_push_subscriptions").delete().eq("id",sub.id);
   }
  }));
 }catch{console.error("Não foi possível enviar o aviso push do suporte.");}
}
