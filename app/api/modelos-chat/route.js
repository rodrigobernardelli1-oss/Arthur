import {createClient} from "@supabase/supabase-js";
import {chatModels} from "../../../lib/chat-models-server.js";
export const dynamic="force-dynamic";
export async function GET(request){
 const token=request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL||process.env.SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||process.env.SUPABASE_ANON_KEY;
 if(!token||!url||!key)return Response.json({error:"Entre novamente no Arthur."},{status:401});
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data,error}=await db.auth.getUser(token);
 if(error||!data.user)return Response.json({error:"Sessão expirada."},{status:401});
 return Response.json({models:chatModels()},{headers:{"Cache-Control":"private, no-store"}});
}

