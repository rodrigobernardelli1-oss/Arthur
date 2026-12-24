import {randomUUID} from "node:crypto";
import {zipSync,strToU8} from "fflate";
import {SOURCES} from "./global-sources.js";
import {makeMegaSulPdf} from "./mega-sul-pdf.js";
import {supabaseServerUrl} from "./push-server.js";
import {createClient} from "@supabase/supabase-js";

export const ZONE="America/Sao_Paulo";
export const BUCKET="arthur-anexos";
const BACKUP_SOURCES={...SOURCES,
  pre_lancamentos:{table:"arthur_acoes_pendentes",label:"Pré-lançamentos",columns:["id","acao","dados","resumo","status","resultado","criado_em","usuario_id"],userColumn:"usuario_id"},
  fornecedores_cadastrados:{table:"arthur_fornecedores",label:"Fornecedores cadastrados",columns:["id","nome","razao_social","cnpj","categoria","criado_em"]},
  baixas_parciais:{table:"arthur_baixas_financeiro",label:"Parcelas e registros de baixa",columns:["id","titulo_id","movimento_id","proposta_id","valor","data_pagamento","banco","usuario_id","criado_em"],userColumn:"usuario_id"},
  respostas_salvas:{table:"arthur_resposta_interface",label:"Respostas salvas e fixadas",columns:["request_id","conversa_id","dados","atualizado_em","usuario_id"],userColumn:"usuario_id"},
  modulos:{table:"arthur_modulos",label:"Módulos cadastrados",columns:["id","empresa_id","nome","icone","criado_em"],companyColumn:"empresa_id",companyValue:"MEGA_SUL"}
};
export const MODES=["geral","chats","banco"];
export const dayAt=(d=new Date())=>new Intl.DateTimeFormat("en-CA",{timeZone:ZONE,year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
export function validDay(s){return /^\d{4}-\d{2}-\d{2}$/.test(s||"") && !isNaN(Date.parse(s+"T12:00:00Z")) && new Date(s+"T12:00:00Z").toISOString().slice(0,10)===s;}
export function previousDay(s){return new Date(Date.parse(s+"T12:00:00Z")-86400000).toISOString().slice(0,10);}
export function localStamp(s){if(!s)return "Horário não informado";const d=new Date(s);return isNaN(d)?"Horário não informado":new Intl.DateTimeFormat("pt-BR",{timeZone:ZONE,dateStyle:"short",timeStyle:"medium"}).format(d);}
export function admin(){
 const url=supabaseServerUrl(),key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)throw new Error("Configure SUPABASE_SERVICE_ROLE_KEY e a URL do Supabase no servidor.");
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}
export async function owner(request){
 const token=request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
 if(!token)return null;
 const db=admin();const {data,error}=await db.auth.getUser(token);
 if(error||!data.user)return null;
 const url=supabaseServerUrl(),key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||process.env.SUPABASE_ANON_KEY;
 if(!key)throw new Error("Chave pública do Supabase não configurada.");
 const scoped=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+token}}});
 return {db:scoped,admin:db,id:data.user.id};
}
export const prefix=id=>id+"/backups-arthur/";
const chatKeys=new Set(["conversas","historico_conversas"]);
const activityFields=["atualizado_em","updated_at","criado_em","created_at"];
function activity(row){return activityFields.map(k=>row[k]).filter(v=>typeof v==="string"&&!isNaN(Date.parse(v)));}
function pick(row,columns){return Object.fromEntries(columns.filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]));}
async function* pages(db,table,configure,deadline,order="id"){
 let offset=0,total=null;
 while(Date.now()<deadline){
  let q=configure(db.from(table).select("*",{count:"exact"})).order(order,{ascending:true}).range(offset,offset+499).abortSignal(AbortSignal.timeout(Math.max(1000,deadline-Date.now())));
  const {data,error,count}=await q;
  if(error||count==null||total!==null&&count!==total)throw new Error("Leitura incompleta de "+table);
  total=count;const rows=data||[];yield rows;offset+=rows.length;
  if(offset>=total)return;
  if(!rows.length)break;
 }
 throw new Error("Tempo de leitura excedido em "+table);
}
function cleanName(s){return String(s).replace(/[^a-zA-Z0-9_-]/g,"_").slice(0,90);}
export async function createBackup(db,user,day,mode="geral",automatic=false,auditDb=null){
 if(!validDay(day)||!MODES.includes(mode))throw new Error("Data ou tipo inválido.");
 if(day>dayAt())throw new Error("Escolha uma data até hoje.");
 const deadline=Date.now()+220000,sections=[],issues=[],files={},maxBytes=64*1024*1024;
 let bytes=0;
 function putBytes(name,data){bytes+=data.length;if(bytes>maxBytes)throw new Error("Backup excede 64 MB descompactados. Nenhum arquivo foi salvo.");files[name]=data;}
 function put(name,content){putBytes(name,strToU8(content));}
 const dayLabel=day.split("-").reverse().join("/");
 const useChats=mode!=="banco",useDb=mode!=="chats";
 const seenAttachments=new Map();
 const fileStorage=auditDb?.storage||admin().storage;
 async function copyAttachments(metadata){
  const items=Array.isArray(metadata)?metadata:Array.isArray(metadata?.arquivos)?metadata.arquivos:[metadata];
  const paths=[];
  for(const attachment of [...items,metadata?.pdf].filter(item=>item?.storagePath)){
   const path=attachment.storagePath,bucket=attachment.storageBucket||"arthur-arte";
   if(![BUCKET,"arthur-arte"].includes(bucket)||!String(path).startsWith(user+"/")||String(path).includes("..")||String(path).includes(String.fromCharCode(92))){
    issues.push("Anexo fora da pasta autorizada: "+String(attachment.filename||"arquivo"));continue;
   }
   const key=bucket+"/"+path;
   if(!seenAttachments.has(key)){
    const {data,error}=await fileStorage.from(bucket).download(path);
    if(error||!data){issues.push("Anexo indisponível: "+String(attachment.filename||"arquivo"));continue;}
    const filename=String(attachment.filename||"anexo").replace(/[^a-zA-Z0-9_.-]/g,"_").slice(0,90);
    const target="anexos/"+String(seenAttachments.size+1).padStart(4,"0")+"-"+filename;
    putBytes(target,new Uint8Array(await data.arrayBuffer()));
    seenAttachments.set(key,target);
   }
   paths.push(seenAttachments.get(key));
  }
  return [...new Set(paths)];
 }
 if(useChats){
  const groups=new Map(),titles=new Map();
  try{
   for await(const rows of pages(db,"arthur_conversas",q=>q.eq("usuario_id",user),deadline)){
    for(const r of rows)titles.set(r.id,{titulo:r.titulo,pasta:r.pasta});
   }
   const end=new Date(Date.parse(day+"T12:00:00Z")+86400000).toISOString().slice(0,10);
   for await(const rows of pages(db,"arthur_mensagens",q=>q.eq("usuario_id",user).gte("criado_em",day+"T00:00:00-03:00").lt("criado_em",end+"T00:00:00-03:00"),deadline)){
    for(const r of rows){
     if(!r.criado_em||dayAt(new Date(r.criado_em))!==day)continue;
     const chat=titles.get(r.conversa_id)||{};
     const key=String(chat.pasta||"Sem pasta");
     if(!groups.has(key))groups.set(key,[]);
     groups.get(key).push({chat:chat.titulo||r.conversa_id,conversa_id:r.conversa_id,mensagem_id:r.id,request_id:r.request_id,papel:r.papel,horario:localStamp(r.criado_em),criado_em:r.criado_em,conteudo:r.conteudo,anexo:r.anexo});
    }
   }
  }catch(e){issues.push(String(e.message));}
  for(const [p,rows] of groups){
   rows.sort((a,b)=>a.criado_em.localeCompare(b.criado_em));
   for(const r of rows){
    const paths=await copyAttachments(r.anexo);
    if(paths.length){r.arquivos_no_zip=paths;r.arquivo_no_zip=paths[0];}
   }
   sections.push({tipo:"Chats",nome:p,rows});
  }
 }
 let auditAvailable=true;
 try{
  if(!auditDb)throw new Error("Auditoria não habilitada para esta conta.");
  const {data:config,error:configError}=await db.from("arthur_backup_config").select("auditoria_iniciada_em").eq("id",true).single();
  if(configError||!config?.auditoria_iniciada_em)throw new Error("Auditoria não configurada.");
  if(Date.parse(day+"T00:00:00-03:00")<Date.parse(config.auditoria_iniciada_em))
   issues.push("O dia selecionado é anterior ao início da auditoria. Alterações e exclusões anteriores podem estar ausentes.");
  const grouped=new Map();
  for await(const rows of pages(auditDb,"arthur_backup_auditoria",q=>q.eq("empresa_id","MEGA_SUL").gte("ocorrido_em",day+"T00:00:00-03:00").lt("ocorrido_em",new Date(Date.parse(day+"T12:00:00Z")+86400000).toISOString().slice(0,10)+"T00:00:00-03:00").or("usuario_id.is.null,usuario_id.eq."+user),deadline)){
   for(const r of rows){
    const isChat=chatKeys.has(r.fonte);
    if(isChat&&!useChats || !isChat&&!useDb)continue;
    const key=r.fonte;if(!grouped.has(key))grouped.set(key,[]);
    const paths=r.fonte==="historico_conversas"?await copyAttachments((r.depois||r.antes)?.anexo):[];
    grouped.get(key).push({horario:localStamp(r.ocorrido_em),operacao:r.operacao,antes:r.antes,depois:r.depois,
     ...(paths.length?{arquivos_no_zip:paths}:{})});
   }
  }
  for(const [key,rows] of grouped)sections.push({tipo:"Alterações no banco",nome:BACKUP_SOURCES[key]?.label||key,rows});
 }catch{auditAvailable=false;issues.push(auditDb?"Auditoria de alterações indisponível. Verifique a migração 07_arthur_backup.sql.":"Auditoria não habilitada para esta conta no servidor. Confira a configuração do agendamento.");}
 if(useDb){
  for(const [key,cfg] of Object.entries(BACKUP_SOURCES)){
   if(chatKeys.has(key)||key==="arquivos_memoria")continue;
   const dated=[],undated=[];
   try{
    for await(const rows of pages(db,cfg.table,q=>{
     if(cfg.userColumn)q=q.eq(cfg.userColumn,user);
     if(cfg.companyColumn)q=q.eq(cfg.companyColumn,cfg.companyValue);
     return q;
    },deadline,cfg.columns[0])){
     for(const r of rows){
      const times=activity(r),record=pick(r,cfg.columns);
      if(!times.length)undated.push(record);
      else if(times.some(t=>dayAt(new Date(t))===day))dated.push({horarios:times.filter(t=>dayAt(new Date(t))===day).map(localStamp),registro:record});
     }
    }
    if(dated.length)sections.push({tipo:"Registros do dia",nome:cfg.label,rows:dated});
    if(undated.length)sections.push({tipo:"Posição atual sem data de alteração",nome:cfg.label,rows:undated});
   }catch{issues.push("Fonte indisponível ou incompleta: "+cfg.label);}
  }
  if(!auditAvailable)issues.push("Exclusões e versões anteriores à auditoria podem não estar disponíveis.");
 }
 const manifest={data:day,tipo:mode,automatico:automatic,gerado_em:new Date().toISOString(),fuso:ZONE,completo:issues.length===0,avisos:issues,grupos:sections.map(s=>({tipo:s.tipo,nome:s.nome,quantidade:s.rows.length})),observacao:"Somente fontes cadastradas e dados da conta. Posições sem timestamp são fotografias atuais. Anexos de chat disponíveis na pasta autorizada são incluídos no ZIP."};
 let md="# Backup Arthur 3.0 — "+dayLabel+"\n\n"+(automatic?"Backup automático geral":"Backup manual")+" · "+mode+"\n\n";
 md+="Gerado em "+localStamp(manifest.gerado_em)+" (Brasília).\n\n";
 if(issues.length)md+="## Avisos\n"+issues.map(x=>"- "+x).join("\n")+"\n\n";
 for(const [i,s] of sections.entries()){
  let part="## "+s.tipo+" · "+s.nome+"\n\n";
  for(const r of s.rows){
   if(s.tipo==="Chats")part+="### "+r.chat+" · "+r.horario+" · "+(r.papel==="user"?"Rodrigo/usuário":"Arthur")+"\n\n"+String(r.conteudo||"")+(r.anexo?"\n\nAnexo: "+JSON.stringify(r.anexo):"")+"\n\n";
   else part+="\u0060\u0060\u0060json\n"+JSON.stringify(r,null,2)+"\n\u0060\u0060\u0060\n\n";
  }
  put("dados/"+String(i+1).padStart(3,"0")+"-"+cleanName(s.tipo)+".json",JSON.stringify(s,null,2));
  md+=part;
 }
 put("manifesto.json",JSON.stringify(manifest,null,2));put("Backup.md",md);
 put("Backup.txt",md.replace(/^#{1,6} /gm,"").replace(/^\x60\x60\x60(?:json)?\s*$/gm,""));
 const pdf=makeMegaSulPdf(md,"Backup Arthur — "+dayLabel);
 const pdfBytes=new Uint8Array(await pdf.arrayBuffer());bytes+=pdfBytes.length;
 if(bytes>maxBytes)throw new Error("Backup excede 64 MB descompactados. Nenhum arquivo foi salvo.");
 files["Backup.pdf"]=pdfBytes;
 const zipped=zipSync(files,{level:6});
 const id=automatic?"auto-"+day:randomUUID(),base=prefix(user)+id;
 const storage=fileStorage.from(BUCKET);
 const upload=async(path,body,type)=>{const {error}=await storage.upload(path,body,{contentType:type,upsert:automatic});if(error)throw new Error("Não foi possível guardar o backup.");};
 await upload(base+".zip",zipped,"application/zip");
 await upload(base+".json",JSON.stringify({...manifest,id,tamanho:zipped.length}),"application/json");
 return {...manifest,id,tamanho:zipped.length};
}

