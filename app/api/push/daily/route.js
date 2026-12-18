import { financialNotification } from "../../../../lib/push-format";
import { adminClient, pushConfig, preferences, sendPush, secretMatches, localDay, addDays, money } from "../../../../lib/push-server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=300;
async function dueInfo(db,today,days) {
  const cutoff=addDays(today,days);
  const base=()=>db.from("financeiro_lancamentos").select("id,descricao,favorecido,valor,vencimento",{count:"exact"})
    .in("tipo",["conta_pagar","salario","retirada"]).in("status",["aberto","confirmado"]).not("vencimento","is",null);
  const [over,day,up,coverage]=await Promise.all([
    base().lt("vencimento",today).order("vencimento").limit(3),
    base().eq("vencimento",today).order("vencimento").limit(3),
    days?base().gt("vencimento",today).lte("vencimento",cutoff).order("vencimento").limit(3):Promise.resolve({data:[],count:0}),
    db.from("financeiro_lancamentos").select("id",{head:true,count:"exact"}).in("tipo",["conta_pagar","salario","retirada"])
  ]);
  if ([over,day,up,coverage].some(r=>r.error)) throw new Error("Financial query failed");
  return {available:coverage.count>0,over:over.count||0,today:day.count||0,up:up.count||0,rows:[...(over.data||[]),...(day.data||[]),...(up.data||[])].slice(0,3)};
}
async function balances(db) {
  const [initial,view]=await Promise.all([
    db.from("financeiro_lancamentos").select("conta_bancaria").eq("tipo","saldo_inicial").neq("status","cancelado").not("conta_bancaria","is",null).limit(1000),
    db.from("v_arthur_saldo_caixa").select("conta_bancaria,saldo,atualizado_ate").limit(1000)
  ]);
  if (initial.error || view.error) throw new Error("Balance query failed");
  const known=new Set((initial.data||[]).map(r=>r.conta_bancaria));
  return (view.data||[]).filter(r=>known.has(r.conta_bancaria) && Number.isFinite(Number(r.saldo)));
}
function payload(p,d,b) {
  const lines=[];
  if ((p.due || p.daily) && d.available===false) {
    if (p.daily) lines.push("⚠️ Sem contas a pagar registradas para conferir");
  } else if (p.due || p.daily) {
    if (d.over) lines.push("🔴 "+d.over+" conta(s) vencida(s)");
    if (d.today) lines.push("🟡 "+d.today+" conta(s) vence(m) hoje");
    if (p.due && d.up) lines.push("📅 "+d.up+" a vencer nos próximos "+p.leadDays+" dia(s)");
    if (p.daily && !d.over && !d.today) lines.push("✅ Nenhuma conta vencida ou com vencimento hoje");
  }
  const low=p.lowBalance?b.filter(r=>Number(r.saldo)<=p.threshold):[];
  if (low.length) lines.push("🟠 "+low.length+" conta(s) com saldo baixo");
  if (!lines.length && !p.daily) return null;
  if (p.showAmounts) {
    if ((p.due||p.daily) && d.rows.length) lines.push(...d.rows.map(r=>"📄 "+(r.favorecido||r.descricao)+" · "+money(r.valor)));
    if (low.length) lines.push(...low.slice(0,3).map(r=>"🏦 "+r.conta_bancaria+" · "+money(r.saldo)));
    if (p.daily && b.length) lines.push("💰 Saldo registrado: "+money(b.reduce((sum,r)=>sum+Number(r.saldo),0)));
  }
  if (!lines.length) lines.push("Confira a posição financeira de hoje");
  return financialNotification(lines);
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
