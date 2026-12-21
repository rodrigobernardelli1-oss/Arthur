import {createClient} from "@supabase/supabase-js";
export const runtime="nodejs";
export async function POST(request){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL||process.env.SUPABASE_URL;
 const anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||process.env.SUPABASE_ANON_KEY;
 const token=request.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
 const reply=(x,status=200)=>Response.json(x,{status,headers:{"Cache-Control":"no-store"}});
 if(!url||!anon||!token)return reply({error:"Entre no Arthur para gerar imagens."},401);
 const db=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data,error}=await db.auth.getUser(token);
 if(error||!data?.user)return reply({error:"Sessão expirada."},401);
 let prompt;try{prompt=(await request.json()).prompt?.trim();}catch{}
 if(!prompt||prompt.length>4000)return reply({error:"Descreva a imagem em até 4.000 caracteres."},400);
 const key=process.env.OPENAI_API_KEY;
 if(!key)return reply({error:"A geração de imagens precisa da chave OpenAI no servidor."},503);
 try{
  const res=await fetch("https://api.openai.com/v1/images/generations",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},
   body:JSON.stringify({model:process.env.OPENAI_IMAGE_MODEL||"gpt-image-1",prompt,size:"1024x1024",n:1}),signal:AbortSignal.timeout(120000)});
  const result=await res.json();
  if(!res.ok||!result.data?.[0]?.b64_json)return reply({error:"A OpenAI não conseguiu gerar a imagem. Confira a configuração e os créditos."},502);
  return reply({image:result.data[0].b64_json});
 }catch{return reply({error:"A geração de imagem falhou. Tente novamente."},503);}
}
