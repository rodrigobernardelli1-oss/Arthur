import {createClient} from "@supabase/supabase-js";
import {waitUntil} from "@vercel/functions";
import {timingSafeEqual} from "node:crypto";
import {advanceScan,initScan,readScan,scanOrigin,scanSignature} from "../../../lib/scan-export.js";
import {parseSlash} from "../../../lib/slash-commands.js";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=300;
const json=(obj,status=200)=>Response.json(obj,{status,headers:{"Cache-Control":"private, no-store"}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function context(request,id){
 const token=request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL||process.env.SUPABASE_URL;
 const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||process.env.SUPABASE_ANON_KEY;
 if(!token||!url||!key||!uuid.test(id||""))return null;
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+token}}});
 const {data,error}=await db.auth.getUser(token);if(error||!data.user)return null;
 const user=data.user.id;
 const {data:job}=await db.from("arthur_chat_jobs").select("id,status,payload").eq("id",id).eq("usuario_id",user).maybeSingle();
 if(!job||parseSlash(job.payload?.message||"").command!=="varredura")return null;
 return {db,user,token,job};
}
export async function GET(request){
 try{
  const p=new URL(request.url).searchParams,id=p.get("id"),ctx=await context(request,id);
  if(!ctx)return json({error:"Sessão ou varredura indisponível."},401);
  const m=await readScan(ctx.db,ctx.user,id);
  if(!m)return json({status:"missing"});
  if(p.has("part")){
   const n=Number(p.get("part"));
   if(!Number.isSafeInteger(n)||n<0||n>=m.chunks)return json({error:"Parte inválida."},400);
   const path=ctx.user+"/varreduras/"+id+"/part-"+String(n).padStart(8,"0")+".jsonl";
   const {data,error}=await ctx.db.storage.from("arthur-anexos").download(path);
   if(error||!data)return json({error:"Parte indisponível."},404);
   return new Response(data,{headers:{"Content-Type":"application/x-ndjson; charset=utf-8","Cache-Control":"private, no-store"}});
  }
  return json(m);
 }catch{return json({error:"Não consegui consultar a varredura."},503);}
}
export async function POST(request){
 try{
  const {id,action}=await request.json(),ctx=await context(request,id);
  if(!ctx)return json({error:"Sessão ou varredura indisponível."},401);
  if(ctx.job.status==="cancelled")return json({error:"Varredura cancelada."},409);
  const origin=scanOrigin(request);
  if(action==="step"){
   const expected=scanSignature(ctx.user,id),received=request.headers.get("x-arthur-step")||"";
   if(!expected||received.length!==expected.length||!timingSafeEqual(Buffer.from(received),Buffer.from(expected)))return json({error:"Acesso inválido."},403);
  }else if(action==="resume"){
   let m=await readScan(ctx.db,ctx.user,id);
   if(!m)m=await initScan(ctx.db,ctx.user,id,ctx.job.payload.message);
   else if(m.status!=="running"||Date.now()-Date.parse(m.updatedAt)<90000)return json(m);
  }else return json({error:"Ação inválida."},400);
  waitUntil(advanceScan(ctx,id,origin).catch(()=>{}));
  return json({status:"running"},202);
 }catch{return json({error:"Não consegui continuar a varredura."},503);}
}

