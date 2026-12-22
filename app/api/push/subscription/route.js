import { saveBoletoChat } from "../../../../lib/boleto-server";
import { testNotification } from "../../../../lib/push-format";
import { adminClient, authenticatedUser, preferences, pushConfig, sendPush, validSubscription } from "../../../../lib/push-server";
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
      const prefs=preferences(body.preferences||{});
      const {error}=await db.from(table).upsert({endpoint:sub.endpoint,user_id:user.id,
        subscription:sub,preferences:prefs,updated_at:new Date().toISOString()},{onConflict:"endpoint"});
      if (error) throw error;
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
