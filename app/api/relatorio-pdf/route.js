import {createClient} from "@supabase/supabase-js";
import {storePdfReport} from "../../../lib/pdf-report-storage.js";
export const runtime="nodejs";
export const maxDuration=60;
export const dynamic="force-dynamic";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply=(status,data)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
export async function POST(request){
 const token=request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL||process.env.SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||process.env.SUPABASE_ANON_KEY;
 if(!token||!url||!key)return reply(401,{error:"Entre novamente no Arthur."});
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+token}}});
 const {data:auth,error:authError}=await db.auth.getUser(token);
 if(authError||!auth.user)return reply(401,{error:"Sessão expirada."});
 let body;try{body=await request.json();}catch{return reply(400,{error:"Solicitação inválida."});}
 const {conversationId,requestId}=body;
 if(!uuid.test(conversationId||"")||!uuid.test(requestId||""))return reply(400,{error:"Identificador inválido."});
 const {data:chat}=await db.from("arthur_conversas").select("id").eq("id",conversationId).eq("usuario_id",auth.user.id).maybeSingle();
 if(!chat)return reply(404,{error:"Conversa não encontrada."});
 const {data:rows,error}=await db.from("arthur_mensagens").select("papel,conteudo").eq("conversa_id",conversationId).eq("request_id",requestId).in("papel",["user","assistant"]);
 const content=rows?.find(r=>r.papel==="assistant")?.conteudo;
 if(error||!content)return reply(404,{error:"Resposta não encontrada."});
 try{
  const pdf=await storePdfReport(db,auth.user.id,conversationId,requestId,content,rows.find(r=>r.papel==="user")?.conteudo);
  return reply(200,{pdf});
 }catch(e){return reply(500,{error:e.message||"Não consegui gerar o PDF."});}
}
