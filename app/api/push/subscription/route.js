import { saveBoletoChat,selectBoletos,boletoPush,localHour } from "../../../../lib/boleto-server";
import { listPayables } from "../../../../lib/financial-alerts";
import { testNotification } from "../../../../lib/push-format";
import { adminClient, authenticatedUser, preferences, pushConfig, sendPush, validSubscription,localDay,addDays } from "../../../../lib/push-server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function POST(request) {
  try {
    if (!pushConfig()) return reply({error:"As notificações ainda precisam ser configuradas pelo administrador."},503);
    const user=await authenticatedUser(request);
    if (!user) return reply({error:"Entre novamente no Arthur."},401);
    if (Number(request.headers.get("content-length")||0)>12000) return reply({error:"Solicitação muito grande."},413);
    const body=await request.json();
    if(body.action==="real_boletos"){
      const db=adminClient(),today=localDay(),hour=localHour(),subs=[];
      for(let offset=0;offset<5000;offset+=500){
        const {data,error}=await db.from("arthur_push_subscriptions").select("id,subscription,preferences")
          .eq("user_id",user.id).order("id").range(offset,offset+499);
        if(error)throw error;subs.push(...(data||[]));if((data||[]).length<500)break;
      }
      if(!subs.length)return reply({sent:0,failed:0,total:0,boletos:0});
      const due=await listPayables(db,today,addDays(today,7));
      const rows=selectBoletos(due.rows,preferences({}),today);
      if(!rows.length)return reply({sent:0,failed:0,total:subs.length,boletos:0,uncertain:due.uncertain});
      const url=await saveBoletoChat(db,user.id,{rows,today,hour,manual:true});
      let sent=0,failed=0;
      for(let i=0;i<subs.length;i+=10)await Promise.all(subs.slice(i,i+10).map(async s=>{
        try{
          await sendPush(s.subscription,boletoPush(rows,true,url,today,hour));sent++;
          const stamp=new Date().toISOString();
          const {error}=await db.from("arthur_push_deliveries").upsert({subscription_id:s.id,local_day:today,claimed_at:stamp,sent_at:stamp},{onConflict:"subscription_id,local_day"});
          if(error)console.error("Não foi possível registrar a entrega manual.");
        }
        catch(e){failed++;if([404,410].includes(e?.statusCode))await db.from("arthur_push_subscriptions").delete().eq("id",s.id).eq("user_id",user.id);}
      }));
      return reply({sent,failed,total:subs.length,boletos:rows.length,uncertain:due.uncertain});
    }
    if (body.action==="test_all") {
      const message=testNotification(body.scenario || "vencimento");
      if (!message) return reply({error:"Selecione um modelo de teste válido."},400);
      if(body.scenario==="boleto")message.url=await saveBoletoChat(adminClient(),user.id,{test:true});
      const db=adminClient(), subscriptions=[];
      for (let offset=0;;offset+=500) {
        const {data,error}=await db.from("arthur_push_subscriptions").select("id,subscription")
          .eq("user_id",user.id).order("id").range(offset,offset+499);
        if (error) throw error;
        subscriptions.push(...(data||[]));
        if ((data||[]).length<500) break;
        if (subscriptions.length>=5000) return reply({error:"Limite de aparelhos excedido."},503);
      }
      let sent=0,failed=0;
      for (let i=0;i<subscriptions.length;i+=10) {
        await Promise.all(subscriptions.slice(i,i+10).map(async row=>{
          try { await sendPush(row.subscription,message); sent++; }
          catch(e) {
            failed++;
            if ([404,410].includes(e?.statusCode)) await db.from("arthur_push_subscriptions").delete().eq("id",row.id).eq("user_id",user.id);
          }
        }));
      }
      return reply({sent,failed,total:subscriptions.length});
    }
    const sub=body.subscription;
    if (!validSubscription(sub)) return reply({error:"A inscrição deste aparelho é inválida."},400);
    const db=adminClient(), table="arthur_push_subscriptions";
    const {data:existing,error:readError}=await db.from(table).select("id,preferences,user_id").eq("endpoint",sub.endpoint).maybeSingle();
    if (readError) throw readError;
    const own=existing?.user_id===user.id;
    if (body.action==="status") return reply({enabled:own,preferences:preferences(own?existing.preferences:{})});
    if (body.action==="save") {
      let prefs=preferences(body.preferences||{});
      if(!own){
        const {data:prior,error:priorError}=await db.from(table).select("preferences").eq("user_id",user.id).order("updated_at",{ascending:false}).limit(1).maybeSingle();
        if(priorError)throw priorError;
        if(prior)prefs=preferences(prior.preferences);
      }
      const {error}=await db.from(table).upsert({endpoint:sub.endpoint,user_id:user.id,
        subscription:sub,preferences:prefs,updated_at:new Date().toISOString()},{onConflict:"endpoint"});
      if (error) throw error;
      // A agenda de boletos é compartilhada pela conta em todos os aparelhos.
      const {error:syncError}=await db.from(table).update({preferences:prefs,updated_at:new Date().toISOString()}).eq("user_id",user.id);
      if(syncError)throw syncError;
      return reply({enabled:true,preferences:prefs});
    }
    if (!own) return reply({error:"Este aparelho ainda não está vinculado à sua conta."},404);
    if (body.action==="remove") {
      const {error}=await db.from(table).delete().eq("id",existing.id).eq("user_id",user.id);
      if (error) throw error;
      return reply({enabled:false});
    }
    if (body.action==="test") {
      const message=testNotification(body.scenario || "vencimento");
      if (!message) return reply({error:"Selecione um modelo de teste válido."},400);
      if(body.scenario==="boleto")message.url=await saveBoletoChat(db,user.id,{test:true});
      await sendPush(sub,message);
      return reply({sent:true});
    }
    return reply({error:"Ação inválida."},400);
  } catch {
    return reply({error:"Não foi possível concluir a configuração das notificações."},500);
  }
}
