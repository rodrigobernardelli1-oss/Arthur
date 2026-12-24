import {createClient} from "@supabase/supabase-js";
import {runFinancialDiagnostics} from "../../../lib/financial-diagnostics.mjs";
export const dynamic="force-dynamic";
export const maxDuration=300;
export async function POST(request){
 const token=request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL||process.env.SUPABASE_URL;
 const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||process.env.SUPABASE_ANON_KEY;
 if(!token||!url||!key)return Response.json({error:"Entre novamente no Arthur."},{status:401});
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data,error}=await db.auth.getUser(token);
 if(error||!data.user)return Response.json({error:"Sessão expirada."},{status:401});
 const deadline=AbortSignal.timeout(220000);
 const fetcher=(url,options)=>fetch(url,{...options,signal:AbortSignal.any([deadline,options.signal].filter(Boolean))});
 try{
  const results=await runFinancialDiagnostics({fetcher});
  return Response.json({ambiente:"Dados sintéticos; sem gravação financeira ou troca de roteamento",results},{headers:{"Cache-Control":"private, no-store"}});
 }catch{return Response.json({error:"O diagnóstico não foi concluído."},{status:502});}
}
