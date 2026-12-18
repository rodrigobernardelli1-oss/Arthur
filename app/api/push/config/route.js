import { adminClient, pushConfig } from "../../../../lib/push-server";
import webpush from "web-push";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET() {
  let ready=false;
  if (pushConfig()) {
    try {
      webpush.setVapidDetails(process.env.VAPID_SUBJECT || "https://arthur-khaki-nine.vercel.app",
        process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY);
      const db=adminClient();
      const checks=await Promise.all([
        db.from("arthur_push_subscriptions").select("id",{head:true}).limit(1),
        db.from("arthur_push_deliveries").select("subscription_id",{head:true}).limit(1),
        db.from("financeiro_lancamentos").select("id",{head:true}).limit(1),
        db.from("v_arthur_saldo_caixa").select("saldo",{head:true}).limit(1)
      ]);
      failures=checks.flatMap((result,i)=>result.error?[{area:["inscricoes","entregas","financeiro","saldo"][i],code:String(result.error.code||"conexao").slice(0,30)}]:[]);
      ready=failures.length===0;
    } catch { ready=false; }
  }
  return Response.json({ready,publicKey:ready?process.env.VAPID_PUBLIC_KEY:null},
    {headers:{"Cache-Control":"no-store"}});
}
