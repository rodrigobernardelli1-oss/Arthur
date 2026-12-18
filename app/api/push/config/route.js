import { adminClient, authenticatedUser, pushConfig } from "../../../../lib/push-server";
import webpush from "web-push";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request) {
  let ready=false, issue=pushConfig()?"assinatura":"ambiente";
  if (pushConfig()) {
    try {
      webpush.setVapidDetails(process.env.VAPID_SUBJECT || "https://arthur-khaki-nine.vercel.app",
        process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY);
      issue="banco";
      const db=adminClient();
      const checks=await Promise.all([
        db.from("arthur_push_subscriptions").select("id",{head:true}).limit(1),
        db.from("arthur_push_deliveries").select("subscription_id",{head:true}).limit(1),
        db.from("financeiro_lancamentos").select("id",{head:true}).limit(1),
        db.from("v_arthur_saldo_caixa").select("saldo",{head:true}).limit(1)
      ]);
      ready=checks.every(result=>!result.error);
      if (ready) issue=null;
    } catch {}
  }
  let authenticated=false;
  try { if (request.headers.get("authorization") && pushConfig()) authenticated=Boolean(await authenticatedUser(request)); } catch {}
  return Response.json({ready,publicKey:ready?process.env.VAPID_PUBLIC_KEY:null,...(authenticated?{issue}:{})},
    {headers:{"Cache-Control":"no-store"}});
}
