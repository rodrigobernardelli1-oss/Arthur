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
  const passed=results.filter(r=>r.modo!=="automatico" && r.cinco_titulos && r.formato_completo && r.documentos?.length===5 && r.documentos.every(d=>d.correto&&d.confirmado));
  const priority=passed.find(r=>r.provedor==="openai")||passed.find(r=>r.provedor==="gemini");
  if(priority){
   const scoped=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+token}}});
   const {error:saveError}=await scoped.from("arthur_diagnosticos_financeiros").upsert({
    usuario_id:data.user.id,provedor_prioritario:priority.provedor,resultado:results.map(r=>({
     modo:r.modo,provedor:r.provedor||null,modelo:r.modelo_efetivo||null,completo:!!(r.cinco_titulos&&r.formato_completo)
    })),atualizado_em:new Date().toISOString()
   },{onConflict:"usuario_id"});
   if(saveError)return Response.json({ambiente:"Dados sintéticos",results,prioridadeSalva:false},{headers:{"Cache-Control":"private, no-store"}});
  }
  return Response.json({prioridade:priority?.provedor||null,prioridadeSalva:!!priority,ambiente:"Dados sintéticos; nenhuma alteração financeira",results},{headers:{"Cache-Control":"private, no-store"}});
 }catch{return Response.json({error:"O diagnóstico não foi concluído."},{status:502});}
}
