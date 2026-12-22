import {balances,payload} from "../../../../lib/legacy-push";
import { listPayables } from "../../../../lib/financial-alerts";
import { financialNotification } from "../../../../lib/push-format";
import { adminClient, pushConfig, preferences, sendPush, secretMatches, localDay, addDays, money } from "../../../../lib/push-server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=300;
async function dueInfo(db,today,days) {
  return listPayables(db,today,addDays(today,days));
}
export async function GET(request) {
  if (!secretMatches(request.headers.get("authorization"),process.env.CRON_SECRET))
    return Response.json({error:"Acesso negado."},{status:401});
  if (!pushConfig()) return Response.json({error:"Configuração pendente."},{status:503});
  try {
    const db=adminClient(),today=localDay(), subs=[];
    for (let offset=0;offset<=5000;offset+=500) {
      const {data,error}=await db.from("arthur_push_subscriptions").select("id,subscription,preferences")
        .order("id").range(offset,offset+499);
      if (error) throw error;
      subs.push(...(data||[]));
      if ((data||[]).length<500) break;
    }
    if (subs.length>5000) return Response.json({error:"Limite de inscrições excedido."},{status:503});
    if (!subs.length) return Response.json({sent:0});
    const prefs=subs.map(s=>preferences(s.preferences));
    const days=[...new Set(prefs.filter(p=>p.due||p.daily).map(p=>p.due?p.leadDays:0))];
    const due=new Map();
    for (const n of days) due.set(n,await dueInfo(db,today,n));
    const balancesNeeded=prefs.some(p=>p.lowBalance || (p.daily && p.showAmounts));
    const bal=balancesNeeded?await balances(db):[];
    let sent=0,failed=0;
    for (let i=0;i<subs.length;i+=10) {
      await Promise.all(subs.slice(i,i+10).map(async (s,j)=>{
        const p=prefs[i+j],d=due.get(p.due?p.leadDays:0)||{over:0,today:0,up:0,rows:[]};
        const msg=payload(p,d,bal);
        if (!msg) return;
        const {error:claimError}=await db.from("arthur_push_deliveries").insert({subscription_id:s.id,local_day:today});
        if (claimError) { if (claimError.code!=="23505") failed++; return; }
        try {
          await sendPush(s.subscription,msg);
          sent++;
          await db.from("arthur_push_deliveries").update({sent_at:new Date().toISOString()}).eq("subscription_id",s.id).eq("local_day",today);
        } catch (e) {
          failed++;
          if ([404,410].includes(e?.statusCode)) await db.from("arthur_push_subscriptions").delete().eq("id",s.id);
          else await db.from("arthur_push_deliveries").delete().eq("subscription_id",s.id).eq("local_day",today);
        }
      }));
    }
    return Response.json({sent,failed},{status:failed?503:200});
  } catch { return Response.json({error:"Não foi possível concluir os avisos."},{status:503}); }
}
