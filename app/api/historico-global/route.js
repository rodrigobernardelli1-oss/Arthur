import {createClient} from "@supabase/supabase-js";
import {SOURCES} from "../../../lib/global-sources.js";
import {scanSourcePages} from "../../../lib/global-search.js";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=300;

export async function GET(request) {
 const token=request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL||process.env.SUPABASE_URL;
 const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||process.env.SUPABASE_ANON_KEY;
 if(!token||!url||!key)return Response.json({error:"Entre novamente no Arthur."},{status:401});
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+token}}});
 const {data,error}=await db.auth.getUser(token);
 if(error||!data.user)return Response.json({error:"Sessão expirada."},{status:401});
 const q=new URL(request.url).searchParams.get("q")||"";
 const terms=(q.slice(0,300).match(/[\p{L}\p{N}]{3,}/gu)||[]).slice(0,12);
 const encoder=new TextEncoder();
 const stream=new ReadableStream({
  async start(controller) {
   const write=obj=>controller.enqueue(encoder.encode(JSON.stringify(obj)+"\n"));
   const deadline=Date.now()+250000,coverage=[];
   try {
    write({type:"consulta",termos:terms,observacao:"Resultados textuais das fontes autorizadas. Datas e situações devem ser conferidas por origem."});
    for(const key of Object.keys(SOURCES)) {
     for await(const page of scanSourcePages(db,key,data.user.id,terms,deadline)) {
      if(page.type==="page")for(const row of page.rows)write({type:"registro",fonte:key,rotulo:SOURCES[key].label,dados:row});
      else {coverage.push(page);write(page);}
     }
    }
    write({type:"cobertura",completa:coverage.every(c=>c.type==="complete"),fontes:coverage});
   } catch {
    try {write({type:"cobertura",completa:false,fontes:coverage});} catch {}
   } finally {try{controller.close();}catch{}}
  }
 });
 return new Response(stream,{headers:{"Content-Type":"application/x-ndjson; charset=utf-8","Content-Disposition":'attachment; filename="arthur-busca-global.jsonl"',"Cache-Control":"private, no-store"}});
}
