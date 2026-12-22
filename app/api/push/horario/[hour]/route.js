import {adminClient,pushConfig,preferences,sendPush,secretMatches,localDay,addDays,money} from "../../../../../lib/push-server";
import {listPayables} from "../../../../../lib/financial-alerts";
import {balances,payload as legacyPayload} from "../../../../../lib/legacy-push";
import {weekday,selectBoletos,saveBoletoChat,boletoPush,claimSlot,finishSlot} from "../../../../../lib/boleto-server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=300;
export async function GET(request,{params}){
 if(!secretMatches(request.headers.get("authorization"),process.env.CRON_SECRET))return Response.json({error:"Acesso negado."},{status:401});
 if(!pushConfig())return Response.json({error:"Notificações não configuradas."},{status:503});
 const utc=Number(params.hour);
 if(!Number.isInteger(utc)||utc<0||utc>23||String(utc)!==params.hour)return Response.json({error:"Horário inválido."},{status:400});
 // Os cron jobs usam UTC. Brasília está três horas atrás.
 const hour=(utc+21)%24,today=localDay();
 try{
  const db=adminClient(),subs=[];
  for(let pos=0;;pos+=500){
   const {data,error}=await db.from("arthur_push_subscriptions").select("id,user_id,subscription,preferences,updated_at").order("id").range(pos,pos+499);
   if(error)throw error;subs.push(...(data||[]));if(!data||data.length<500)break;
   if(pos>=5000)throw new Error("Limite de aparelhos excedido.");
  }
  const latest=new Map();
  for(const sub of subs){
   const prev=latest.get(sub.user_id);
   if(!prev||String(sub.updated_at||"")>String(prev.updated_at||""))latest.set(sub.user_id,sub);
  }
  const eligible=subs.map(s=>({...s,p:preferences(latest.get(s.user_id)?.preferences)})).map(s=>({...s,
   boleto:s.p.boletoEnabled&&s.p.boletoDays.includes(weekday(today))&&s.p.boletoHours.includes(hour),
   legacy:hour===8&&(s.p.daily||s.p.lowBalance)
  })).filter(s=>s.boleto||s.legacy);
  if(!eligible.length)return Response.json({sent:0,hour});
  const max=Math.max(0,...eligible.filter(s=>s.boleto).flatMap(s=>s.p.boletoLead),...eligible.filter(s=>s.legacy&&s.p.daily).map(s=>s.p.leadDays));
  const due=await listPayables(db,today,addDays(today,max));
  let bal=[];
  if(eligible.some(s=>s.legacy&&(s.p.lowBalance||(s.p.daily&&s.p.showAmounts)))) {
   try {bal=await balances(db);} catch { /* Um erro de saldo não impede os avisos de boletos. */ }
  }
  const chats=new Map();let sent=0,failed=0,skipped=0;
  for(let pos=0;pos<eligible.length;pos+=10){
   await Promise.all(eligible.slice(pos,pos+10).map(async s=>{
    const rows=s.boleto?selectBoletos(due.rows,s.p,today):[];
    const legacy=s.legacy?legacyPayload({...s.p,due:false},due,bal):null;
    if(!rows.length&&!legacy){skipped++;return;}
    let claim;
    try{
     claim=await claimSlot(db,s.id,today,hour);
     if(!claim){skipped++;return;}
     // O chat reúne a lista mais abrangente solicitada pelos aparelhos da mesma conta.
     if(rows.length&&!chats.has(s.user_id)){
      const same=eligible.filter(x=>x.user_id===s.user_id&&x.boleto);
      const combined={boletoLead:[...new Set(same.flatMap(x=>x.p.boletoLead))],
       boletoOverdue:same.some(x=>x.p.boletoOverdue),boletoToday:same.some(x=>x.p.boletoToday)};
      chats.set(s.user_id,saveBoletoChat(db,s.user_id,{rows:selectBoletos(due.rows,combined,today),today,hour}));
     }
     const url=rows.length?await chats.get(s.user_id):null;
     let message=rows.length?boletoPush(rows,s.p.boletoDetails,url,today,hour):legacy;
     if(rows.length&&legacy)message={...message,body:(message.body+"\n"+legacy.body).slice(0,240)};
     await sendPush(s.subscription,message);
     await finishSlot(db,s.id,today,claim,true);sent++;
    }catch(e){
     failed++;
     if([404,410].includes(e?.statusCode))await db.from("arthur_push_subscriptions").delete().eq("id",s.id);
     else if(claim)try{await finishSlot(db,s.id,today,claim,false);}catch{}
    }
   }));
  }
  return Response.json({sent,failed,skipped,hour,uncertain:due.uncertain},{status:failed?503:200});
 }catch{return Response.json({error:"Não foi possível concluir os avisos."},{status:503});}
}
