import {createHash,randomUUID} from "node:crypto";
import {addDays,localDay,money} from "./push-server";

function uuid(text){
 const h=createHash("sha256").update(text).digest("hex").slice(0,32).split("");
 h[12]="4";h[16]="a";const s=h.join("");
 return s.slice(0,8)+"-"+s.slice(8,12)+"-"+s.slice(12,16)+"-"+s.slice(16,20)+"-"+s.slice(20);
}
export const boletoChatId=uid=>uuid("arthur-boleto-chat:"+uid);
export const localHour=()=>Number(new Intl.DateTimeFormat("en-GB",{timeZone:"America/Sao_Paulo",hour:"2-digit",hourCycle:"h23"}).format(new Date()));
export function weekday(day){return new Date(day+"T12:00:00Z").getUTCDay();}
export function selectBoletos(rows,p,today){
 const lead=new Set(p.boletoLead||[]),max=Math.max(0,...lead);
 return rows.filter(r=>{
  const days=Math.round((Date.parse(r.vencimento+"T12:00:00Z")-Date.parse(today+"T12:00:00Z"))/86400000);
  return days<0?p.boletoOverdue:days===0?p.boletoToday:days<=max;
 }).map(r=>({...r,dias:Math.round((Date.parse(r.vencimento+"T12:00:00Z")-Date.parse(today+"T12:00:00Z"))/86400000)}));
}
export function boletoLabel(days){return days<0?"🔴 Atrasado":days===0?"🟡 Vence hoje":"🟡 Em aberto · "+days+" dia(s)";}
function dateBR(d){return d.split("-").reverse().join("/");}
function clean(v){return String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();}
async function attachments(db,uid,rows){
 if(!rows.some(r=>r.documento))return [];
 const {data,error}=await db.from("arthur_mensagens").select("conteudo,anexo").eq("usuario_id",uid)
   .not("anexo","is",null).order("criado_em",{ascending:false}).limit(1000);
 if(error)return [];
 const found=[],seen=new Set();
 for(const m of data||[]){
  const list=Array.isArray(m.anexo)?m.anexo:m.anexo?.arquivos||[m.anexo];
  for(const a of list){
   if(!a?.storagePath||!a.filename||!["application/pdf","image/png","image/jpeg","image/webp"].includes(a.mimeType))continue;
   const text=clean(m.conteudo+" "+a.filename);
   if(!rows.some(r=>r.documento&&String(r.documento).length>=4&&text.includes(clean(r.documento))&&
     (clean(r.fornecedor).length>=3&&text.includes(clean(r.fornecedor)))))continue;
   if(!seen.has(a.storagePath)){seen.add(a.storagePath);found.push(a);}
   if(found.length>=10)return found;
  }
 }
 return found;
}
export async function saveBoletoChat(db,uid,{rows=[],today=localDay(),hour=localHour(),test=false,manual=false}){
 const chat=boletoChatId(uid),request=test?"boleto:teste:"+randomUUID():manual?"boleto:manual:"+randomUUID():"boleto:"+uid+":"+today+":"+hour;
 const {error:chatError}=await db.from("arthur_conversas").upsert({
   id:chat,usuario_id:uid,titulo:"Boletos · Alertas",pasta:"🧾 Boleto"
 },{onConflict:"id",ignoreDuplicates:true});
 if(chatError)throw chatError;
 const files=test?[]:await attachments(db,uid,rows);
 const body=test?"🧪 **Teste de notificação de boletos**\n\nEste aviso é um exemplo. Nenhum pagamento foi alterado.":
  "Posição na data do aviso. A situação atual aparece nos cartões abaixo.\n\n**🧾 Boletos · "+dateBR(today)+" · "+String(hour).padStart(2,"0")+"h**\n\n"+
  rows.map(r=>"- "+boletoLabel(r.dias)+" · **"+r.fornecedor+"**\n  Valor: "+money(r.valor)+" · Vencimento: "+dateBR(r.vencimento)+
    (r.documento?" · Documento: "+r.documento:"")+(r.descricao?" · "+r.descricao:"")).join("\n\n")+
  "\n\nTotal em aberto nesta lista · **"+money(rows.reduce((s,r)=>s+r.valor,0))+"**";
 const {error}=await db.from("arthur_mensagens").upsert({usuario_id:uid,conversa_id:chat,request_id:request,papel:"assistant",
  conteudo:body,anexo:{tipo:"alerta_boleto",boletos:rows,arquivos:files,test}}, {onConflict:"request_id,papel",ignoreDuplicates:true});
 if(error)throw error;
 const {data:message,error:readError}=await db.from("arthur_mensagens").select("id").eq("usuario_id",uid).eq("request_id",request).eq("papel","assistant").single();
 if(readError)throw readError;
 await db.from("arthur_conversas").update({atualizado_em:new Date().toISOString()}).eq("id",chat).eq("usuario_id",uid);
 return "/agente?pasta=boletos&conversa="+chat+"&mensagem="+encodeURIComponent(message.id);
}
export function boletoPush(rows,details,url,today,hour){
 const over=rows.filter(r=>r.dias<0).length,now=rows.filter(r=>r.dias===0).length,up=rows.length-over-now;
 const upcoming=[3,5,7].map(n=>({n,count:rows.filter(r=>r.dias===n).length})).filter(x=>x.count).map(x=>"🟡 "+x.count+" em "+x.n+" dia(s)");
 const other=rows.filter(r=>r.dias>0&&![3,5,7].includes(r.dias)).length;
 const summary=[over?"🔴 "+over+" atrasado(s)":"",now?"🟡 "+now+" vence(m) hoje":"",...upcoming,other?"🟡 "+other+" a vencer":""].filter(Boolean).join(" · ");
 const ordered=[...rows].sort((a,b)=>Math.abs(a.dias)-Math.abs(b.dias));
 const detail=details?ordered.slice(0,3).map(r=>
   (r.dias<0?"🔴 ":"🟡 ")+String(r.fornecedor).slice(0,34)+
   (r.documento?" · Nº "+String(r.documento).slice(0,20):"")+" · "+money(r.valor)
 ).join("\n"):"";
 const extra=details&&rows.length>3?"\n+"+(rows.length-3)+" no chat":"";
 const body=summary+(detail?"\n"+detail:"")+extra+"\nToque para abrir os boletos.";
 return {title:"🧾 Arthur · Boletos",body:body.slice(0,240),url,tag:"boleto-"+today+"-"+hour};
}
export async function claimSlot(db,subscription,today,hour){
 const stamp=new Date().toISOString();
 const {error}=await db.from("arthur_push_deliveries").insert({subscription_id:subscription,local_day:today,claimed_at:stamp});
 if(!error)return {stamp,previous:null};
 if(error.code!=="23505")throw error;
 const {data:r,error:e}=await db.from("arthur_push_deliveries").select("claimed_at,sent_at").eq("subscription_id",subscription).eq("local_day",today).single();
 if(e)throw e;
 if(r.sent_at){
   const sentHour=Number(new Intl.DateTimeFormat("en-GB",{timeZone:"America/Sao_Paulo",hour:"2-digit",hourCycle:"h23"}).format(new Date(r.sent_at)));
   if(sentHour>=hour)return null;
 }else if(Date.now()-Date.parse(r.claimed_at)<15*60*1000)return null;
 let q=db.from("arthur_push_deliveries").update({claimed_at:stamp,sent_at:null}).eq("subscription_id",subscription).eq("local_day",today).eq("claimed_at",r.claimed_at);
 const {data,error:claimError}=await q.select("subscription_id");
 if(claimError)throw claimError;
 return data?.length?{stamp,previous:r.sent_at}:null;
}
export async function finishSlot(db,id,day,claim,success){
 const table=db.from("arthur_push_deliveries");
 let q=success?table.update({sent_at:new Date().toISOString()}):
   claim.previous?table.update({sent_at:claim.previous}):table.delete();
 const {error}=await q.eq("subscription_id",id).eq("local_day",day).eq("claimed_at",claim.stamp);
 if(error)throw error;
}
