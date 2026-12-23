import {owner,createBackup,prefix,BUCKET,admin} from "../../../lib/backup-arthur.js";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=300;
const idPattern=/^(?:auto-\d{4}-\d{2}-\d{2}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET(request){
 try{
  const ctx=await owner(request);if(!ctx)return json({error:"Entre novamente no Arthur."},401);
  const storage=ctx.admin.storage.from(BUCKET),base=prefix(ctx.id);
  const params=new URL(request.url).searchParams;
  if(params.has("status")){
   const {data,error}=await ctx.db.from("arthur_backup_config").select("auditoria_iniciada_em").eq("id",true).single();
   return json({conta:ctx.id,agendado:process.env.ARTHUR_BACKUP_USER_ID===ctx.id && Boolean(process.env.CRON_SECRET),contaConfigurada:process.env.ARTHUR_BACKUP_USER_ID===ctx.id,cronConfigurado:Boolean(process.env.CRON_SECRET),auditoriaDesde:data?.auditoria_iniciada_em||null,auditoria:!error&&Boolean(data?.auditoria_iniciada_em)});
  }
  const id=params.get("id");
  if(id){
   if(!idPattern.test(id))return json({error:"Backup inválido."},400);
   const {data,error}=await storage.createSignedUrl(base+id+".zip",120,{download:"Arthur-Backup-"+id+".zip"});
   if(error||!data)return json({error:"Backup não encontrado."},404);
   return json({url:data.signedUrl});
  }
  const entries=[];
  for(let offset=0;;offset+=100){
   const {data,error}=await storage.list(base.slice(0,-1),{limit:100,offset,sortBy:{column:"name",order:"asc"}});
   if(error)throw new Error("Não consegui listar os backups.");
   const rows=data||[];
   for(const item of rows.filter(x=>x.name.endsWith(".json")&&idPattern.test(x.name.slice(0,-5)))){
    const {data:blob,error:e}=await storage.download(base+item.name);
    if(!e&&blob){try{entries.push(await blob.text().then(JSON.parse));}catch{}}
   }
   if(rows.length<100)break;
  }
  entries.sort((a,b)=>String(b.gerado_em).localeCompare(String(a.gerado_em)));
  return json({backups:entries});
 }catch(e){return json({error:e.message||"Falha ao consultar backups."},503);}
}
export async function POST(request){
 try{
  const ctx=await owner(request);if(!ctx)return json({error:"Entre novamente no Arthur."},401);
  const body=await request.json();
  const result=await createBackup(ctx.db,ctx.id,body.data,body.tipo,false,process.env.ARTHUR_BACKUP_USER_ID===ctx.id?ctx.admin:null);
  return json({backup:result},201);
 }catch(e){return json({error:e.message||"Não consegui gerar o backup."},400);}
}

