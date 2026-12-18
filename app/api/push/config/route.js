import { pushConfig } from "../../../../lib/push-server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET() {
  return Response.json({ready:pushConfig(),publicKey:pushConfig()?process.env.VAPID_PUBLIC_KEY:null},
    {headers:{"Cache-Control":"no-store"}});
}
