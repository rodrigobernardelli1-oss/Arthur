import {createHmac} from "node:crypto";
import {unzipSync,strFromU8} from "fflate";
import {SOURCES} from "./global-sources.js";
import {matchesScan,parseSlash,scanTerms} from "./slash-commands.js";
import {admin,prefix,BUCKET} from "./backup-arthur.js";

const keys=Object.keys(SOURCES);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const root=(user,id)=>{
 if(!uuid.test(user)||!uuid.test(id))throw new Error("Identificador inválido.");
 return user+"/varreduras/"+id+"/";
};
const storage=db=>db.storage.from(BUCKET);
async function put(db,path,data,type){
 const {error}=await storage(db).upload(path,data,{contentType:type,upsert:true});
 if(error)throw new Error("Não consegui guardar a varredura.");
}
export async function readScan(db,user,id){
 const {data,error}=await storage(db).download(root(user,id)+"manifest.json");
 if(error||!data)return null;
 return JSON.parse(await data.text());
}
async function save(db,user,id,m){
 m.updatedAt=new Date().toISOString();
 await put(db,root(user,id)+"manifest.json",JSON.stringify(m),"application/json");
}
export async function initScan(db,user,id,query){
 const existing=await readScan(db,user,id);
 if(existing)return existing;
 const m={version:1,id,query,startedAt:new Date().toISOString(),status:"running",
  source:0,offset:0,expected:null,backupOffset:0,chunks:0,records:0,issues:[],coverage:[]};
 await save(db,user,id,m);return m;
}
function issue(m,detail){if(!m.issues.includes(detail))m.issues.push(detail);}
async function writeRows(db,user,id,m,rows){
 let batch="",bytes=0;
 async function flush(){
  if(!batch)return;
  await put(db,root(user,id)+"part-"+String(m.chunks).padStart(8,"0")+".jsonl",batch,"application/x-ndjson");
  m.chunks++;batch="";bytes=0;
 }
 for(const row of rows){
  const line=JSON.stringify(row)+"\n",size=Buffer.byteLength(line);
  if(size>12*1024*1024){issue(m,"Registro maior que 12 MB omitido: "+(row.fonte||"backup"));continue;}
  if(bytes+size>5*1024*1024)await flush();
  batch+=line;bytes+=size;m.records++;
 }
 await flush();
}
async function sourcePage(db,user,id,m,terms){
 const key=keys[m.source],cfg=SOURCES[key];
 let q=db.from(cfg.table).select(cfg.columns.join(","),{count:"exact"});
 if(cfg.userColumn)q=q.eq(cfg.userColumn,user);
 if(cfg.companyColumn)q=q.eq(cfg.companyColumn,cfg.companyValue);
 if(cfg.activeColumn)q=q.eq(cfg.activeColumn,true);
 q=q.order(cfg.columns[0],{ascending:true}).range(m.offset,m.offset+499).abortSignal(AbortSignal.timeout(12000));
 const {data,error,count}=await q;
 if(error||count==null)throw new Error("Fonte indisponível");
 if(m.expected!==null&&m.expected!==count)issue(m,"A contagem mudou durante a leitura de "+key+".");
 m.expected=count;
 const rows=data||[];
 if(!rows.length&&m.offset<count)throw new Error("Página vazia antes do fim");
 await writeRows(db,user,id,m,rows.filter(r=>matchesScan(r,terms,m.query)).map(dados=>({tipo:"registro",fonte:key,rotulo:cfg.label,dados})));
 m.offset+=rows.length;
 if(m.offset>=count){
  m.coverage.push({fonte:key,lidos:m.offset,total:count});
  m.source++;m.offset=0;m.expected=null;
 }
}
const zipName=/^(?:auto-\d{4}-\d{2}-\d{2}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.zip$/i;
async function backupPage(db,user,id,m,terms){
 let storageAdmin;
 try{storageAdmin=admin().storage.from(BUCKET);}catch{m.backupsDone=true;throw new Error("Backups indisponíveis");}
 const base=prefix(user);
 const {data,error}=await storageAdmin.list(base.slice(0,-1),{limit:100,offset:m.backupOffset,sortBy:{column:"name",order:"asc"}});
 if(error){m.backupsDone=true;throw new Error("Backups indisponíveis");}
 const entries=data||[];
 if(!entries.length){m.backupsDone=true;return;}
 // Um arquivo por passo para preservar a posição entre execuções.
 const entry=entries[0];
 if(zipName.test(entry.name)){
  const {data:blob,error:e}=await storageAdmin.download(base+entry.name);
  if(e||!blob||blob.size>70*1024*1024)throw new Error("Backup indisponível ou muito grande");
  let total=0;
  const zip=unzipSync(new Uint8Array(await blob.arrayBuffer()),{filter:file=>{
   if(!/^dados\/[^/]+\.json$/.test(file.name))return false;
   total+=file.originalSize;
   if(total>64*1024*1024)throw new Error("Backup excede o limite seguro de extração");
   return true;
  }});
  const rows=[];
  for(const [name,bytes] of Object.entries(zip)){
   const section=JSON.parse(strFromU8(bytes));
   for(const dados of (Array.isArray(section.rows)?section.rows:[]))if(matchesScan(dados,terms,m.query))
    rows.push({tipo:"backup",backup:entry.name,fonte:section.nome||name,dados});
  }
  await writeRows(db,user,id,m,rows);
 }
 m.backupOffset++;
}
export function scanSignature(user,id){
 const secret=process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.CRON_SECRET;
 return secret?createHmac("sha256",secret).update("arthur-scan:"+user+":"+id).digest("hex"):null;
}
export function scanOrigin(request){
 const host=(process.env.VERCEL_ENV==="production" && process.env.VERCEL_PROJECT_PRODUCTION_URL)||process.env.VERCEL_URL;
 if(host&&/^[a-z0-9.-]+$/i.test(host))return "https://"+host;
 const url=new URL(request.url);
 if(["localhost","127.0.0.1"].includes(url.hostname))return url.origin;
 return null;
}
export async function advanceScan(ctx,id,origin){
 const {db,user,token}=ctx;
 const m=await readScan(db,user,id);if(!m||m.status!=="running")return;
 const terms=scanTerms(m.query),until=Date.now()+15000;
 while(Date.now()<until && m.status==="running"){
  const {data:job}=await db.from("arthur_chat_jobs").select("status").eq("id",id).eq("usuario_id",user).maybeSingle();
  if(!job||job.status==="cancelled"){m.status="cancelled";await save(db,user,id,m);return;}
  const key=m.source<keys.length?keys[m.source]:"backups";
  const before={chunks:m.chunks,records:m.records,expected:m.expected};
  try{
   if(m.source<keys.length)await sourcePage(db,user,id,m,terms);
   else if(!m.backupsDone)await backupPage(db,user,id,m,terms);
   else {m.status=m.issues.length?"partial":"complete";break;}
   m.retry=0;
  }catch(e){
   Object.assign(m,before);
   if(m.backupsDone){issue(m,"Busca de backups incompleta: "+String(e.message).slice(0,100));m.retry=0;await save(db,user,id,m);continue;}
   m.retry=(m.retry||0)+1;
   if(m.retry<3){await save(db,user,id,m);continue;}
   issue(m,"Leitura incompleta de "+key+": "+String(e.message||"erro").slice(0,100));
   m.retry=0;
   if(m.source<keys.length){m.coverage.push({fonte:key,lidos:m.offset,total:m.expected,incompleta:true});m.source++;m.offset=0;m.expected=null;}
   else m.backupOffset++;
  }
  await save(db,user,id,m);
 }
 if(m.status==="running"&&m.backupsDone){m.status=m.issues.length?"partial":"complete";}
 await save(db,user,id,m);
 if(m.status==="running"&&origin&&scanSignature(user,id)){
  try{
   const r=await fetch(origin+"/api/varredura",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token,"x-arthur-step":scanSignature(user,id)},body:JSON.stringify({id,action:"step"}),signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw new Error("Continuação indisponível");
  }catch{ /* O usuário pode retomar com uma sessão válida. */ }
 }
}

