import { adminClient, pushConfig } from "../../../../lib/push-server";
import webpush from "web-push";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET() {
  let ready=false,issue="ambiente",failures=[];
  if (pushConfig()) {
    try {
      issue="assinatura";
      webpush.setVapidDetails(process.env.VAPID_SUBJECT || "https://arthur-khaki-nine.vercel.app",
        process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY);
      issue="banco";
      const db=adminClient();
      const checks=await Promise.all([
        ["inscrições",db.from("arthur_push_subscriptions").select("id",{head:true}).limit(1)],
        ["entregas",db.from("arthur_push_deliveries").select("subscription_id",{head:true}).limit(1)],
        ["lançamentos",db.from("financeiro_lancamentos").select("id",{head:true}).limit(1)],
        ["contas a pagar",db.from("contas_pagar").select("id",{head:true}).limit(1)],
        ["saldo",db.from("v_arthur_saldo_caixa").select("saldo",{head:true}).limit(1)]
      ].map(async ([area,query])=>({area,result:await query})));
      failures=checks.filter(x=>x.result.error).map(x=>({area:x.area,code:String(x.result.error.code||"consulta").slice(0,24)}));
      ready=failures.length===0;
      if (ready) issue=null;
    } catch { ready=false; }
  }
  return Response.json({ready,issue,failures,publicKey:ready?process.env.VAPID_PUBLIC_KEY:null},
    {headers:{"Cache-Control":"no-store"}});
}
