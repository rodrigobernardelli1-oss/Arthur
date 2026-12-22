import {createClient} from "@supabase/supabase-js";
import {supabaseServerUrl} from "./push-server";
export const SUPPORT_EMAIL="eliassoaresdiniz2@gmail.com.br";
export function supportAdmin(){
 const url=supabaseServerUrl(),key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)throw new Error("Configuração do suporte pendente.");
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}
export async function supportSession(req){
 const token=req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
 if(!token)return null;
 const db=supportAdmin(),{data,error}=await db.auth.getUser(token);
 if(error||!data.user)return null;
 const user=data.user;
 return {db,user,staff:user.email?.trim().toLowerCase()===SUPPORT_EMAIL && Boolean(user.email_confirmed_at) && user.app_metadata?.arthur_role==="suporte"};
}
export function fail(message,status=400){return Response.json({error:message},{status,headers:{"Cache-Control":"no-store"}});}
export function ok(data){return Response.json(data,{headers:{"Cache-Control":"no-store"}});}
export const validId=id=>typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
export async function threadFor(ctx,id){
 if(!validId(id))return null;
 let q=ctx.db.from("arthur_suporte_conversas").select("*").eq("id",id);
 if(!ctx.staff)q=q.eq("usuario_id",ctx.user.id);
 const {data,error}=await q.maybeSingle();if(error)throw error;return data;
}
export async function ownThread(ctx){
 const {db,user}=ctx;
 const {data,error}=await db.from("arthur_suporte_conversas").upsert({usuario_id:user.id,nome:user.user_metadata?.name||user.email||"Usuário"},{onConflict:"usuario_id",ignoreDuplicates:true});
 if(error)throw error;
 const result=await db.from("arthur_suporte_conversas").select("*").eq("usuario_id",user.id).single();
 if(result.error)throw result.error;return result.data;
}
