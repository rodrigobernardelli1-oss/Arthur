import {unzipSync,strFromU8} from "fflate";
import {hash,uuid} from "./chatgpt-sync";
export function backupCut(name){
 const m=name.match(/Corte[_ -](\d{2})[-_/](\d{2})[_ -]Dezembro/i);
 return m?"2026-12-"+m[2]:"";
}
export function backupParts(bytes){
 let size=0,count=0;const omitted=[];
 const files=unzipSync(bytes,{filter:e=>{
  if(++count>2000)throw new Error("ZIP com arquivos demais.");
  if(e.name.endsWith("/"))return false;
  if(!/\.(csv|txt|md|json)$/i.test(e.name)||/SHA256\.txt$/i.test(e.name)){omitted.push(e.name);return false;}
  size+=e.originalSize;if(size>8*1024*1024)throw new Error("Os textos descompactados excedem 8 MB.");
  return true;
 }});
 const parts=[];let current="";
 for(const [name,bytes] of Object.entries(files)){
  const text=strFromU8(bytes).replace(/^\uFEFF/,"");
  if(!text.trim())continue;
  const section="### "+name+"\n"+text+"\n\n";
  for(let i=0;i<section.length;i+=45000){
   const piece=section.slice(i,i+45000);
   if(current.length+piece.length>50000){parts.push(current);current="";}
   current+=piece;
  }
 }
 if(current)parts.push(current);
 return {parts,omitted};
}
export async function importFinanceBackup(db,user,file,progress){
 if(file.size>40*1024*1024)throw new Error("O ZIP pode ter até 40 MB.");
 const cut=backupCut(file.name);if(!cut)throw new Error("Nome de backup sem data de corte reconhecida: "+file.name);
 const {parts,omitted}=backupParts(new Uint8Array(await file.arrayBuffer()));
 if(!parts.length)throw new Error("Nenhum texto encontrado no ZIP.");
 const rows=[];
 for(let i=0;i<parts.length;i++){
  const title="Backup diário Financeiro · corte "+cut+" · parte "+String(i+1).padStart(2,"0");
  const content="Fonte: "+file.name+"\nCorte: "+cut+"\nArquivos textuais extraídos do backup. Documentos binários permanecem no ZIP original.\n\n"+parts[i];
  const id=uuid(await hash("finance-backup-text-v1|"+cut+"|"+await hash(content)));
  rows.push({id,empresa_id:"MEGA_SUL",titulo:title,modulo:"💲 Financeiro",arquivo_nome:file.name,conteudo:content,
   search_text:title+"\n"+content,criado_por:user,ativo:true});
 }
 for(let i=0;i<rows.length;i+=10){
  const {error}=await db.from("arthur_base_conhecimento").upsert(rows.slice(i,i+10),{onConflict:"id",ignoreDuplicates:true});
  if(error)throw new Error("Falha ao salvar "+file.name+": "+error.message);
  progress?.(Math.min(i+10,rows.length),rows.length);
 }
 return {parts:parts.length,omitted:omitted.length,cut};
}
