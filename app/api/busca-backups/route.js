import {owner,dayAt} from "../../../lib/backup-arthur.js";
import {searchSavedBackups} from "../../../lib/search-backups.js";
import {normalizeScan} from "../../../lib/slash-commands.js";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=300;
export async function GET(request){
 try{
  const ctx=await owner(request);
  if(!ctx)return Response.json({error:"Entre novamente no Arthur."},{status:401});
  const p=new URL(request.url).searchParams,q=String(p.get("q")||"").slice(0,300),date=p.get("date")||"";
  if(date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))return Response.json({error:"Data inválida."},{status:400});
  const terms=normalizeScan(q).match(/[a-z0-9]{2,}/g)||[];
  const encoder=new TextEncoder();
  const stream=new ReadableStream({async start(controller){
   const write=x=>controller.enqueue(encoder.encode(JSON.stringify(x)+"\n"));
   try{
    for await(const item of searchSavedBackups(ctx.id,terms,Date.now()+240000,ctx.admin)){
     if(item.type==="backup_registro"&&date){
      const r=item.dados,ts=r?.criado_em||r?.ocorrido_em||r?.atualizado_em;
      let day=item.data;
      if(ts&&!isNaN(Date.parse(ts)))day=dayAt(new Date(ts));
      if(day!==date)continue;
     }
     write(item);
    }
   }catch{try{write({type:"backup_cobertura",complete:false,issues:1});}catch{}}
   finally{try{controller.close();}catch{}}
  }});
  return new Response(stream,{headers:{"Content-Type":"application/x-ndjson; charset=utf-8","Cache-Control":"private, no-store"}});
 }catch{return Response.json({error:"Não foi possível consultar seus backups."},{status:503});}
}

