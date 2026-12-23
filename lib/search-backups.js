import {unzipSync,strFromU8} from "fflate";
import {admin,prefix,BUCKET} from "./backup-arthur.js";
import {matchesScan} from "./slash-commands.js";

// Somente backups da conta autenticada. O chamador deve validar a sessão.
export async function* searchSavedBackups(user,terms=[],deadline=Date.now()+120000,storageClient=null,request=""){
 if(!user)throw new Error("Sessão inválida.");
 const storage=(storageClient||admin()).storage.from(BUCKET),base=prefix(user);
 const valid=/^(?:auto-\d{4}-\d{2}-\d{2}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.zip$/i;
 let offset=0,examined=0,matched=0,issues=0;
 while(Date.now()<deadline){
  const {data,error}=await storage.list(base.slice(0,-1),{limit:100,offset,sortBy:{column:"name",order:"asc"}});
  if(error)throw new Error("Não foi possível listar seus backups.");
  const list=data||[];
  for(const entry of list.filter(x=>valid.test(x.name))){
   if(Date.now()>=deadline){yield {type:"backup_cobertura",complete:false,examined,matched,issues};return;}
   try{
    const {data:blob,error:e}=await storage.download(base+entry.name);
    if(e||!blob||blob.size>70*1024*1024)throw new Error("Arquivo indisponível ou grande demais.");
    const {data:metaBlob}=await storage.download(base+entry.name.replace(/\.zip$/i,".json"));
    let meta=null;try{meta=metaBlob?JSON.parse(await metaBlob.text()):null;}catch{}
    let skipped=false;
    const zip=unzipSync(new Uint8Array(await blob.arrayBuffer()),{filter:f=>{if(!/^dados\/[^/]+\.json$/.test(f.name))return false;if(f.originalSize>64*1024*1024){skipped=true;return false;}return true;}});
    for(const [name,bytes] of Object.entries(zip)){
     const section=JSON.parse(strFromU8(bytes));
     for(const row of (Array.isArray(section.rows)?section.rows:[])){
      examined++;
      if(matchesScan(row,terms,request)){
       matched++;
       yield {type:"backup_registro",backup:entry.name,data:meta?.data||entry.name.match(/auto-(\d{4}-\d{2}-\d{2})/)?.[1]||null,secao:section.nome||name,tipo:section.tipo,dados:row};
      }
     }
    }
    if(skipped)issues++;
   }catch{issues++;yield {type:"backup_erro",backup:entry.name};}
  }
  offset+=list.length;
  if(list.length<100){yield {type:"backup_cobertura",complete:issues===0,examined,matched,issues};return;}
 }
 yield {type:"backup_cobertura",complete:false,examined,matched,issues};
}

