import { adminClient, authenticatedUser, localDay, addDays } from "../../../../lib/push-server";
import { listPayables } from "../../../../lib/financial-alerts";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request) {
  const headers={"Cache-Control":"no-store"};
  try {
    if (!(await authenticatedUser(request))) return Response.json({error:"Entre novamente no Arthur."},{status:401,headers});
    const today=localDay(),data=await listPayables(adminClient(),today,addDays(today,7));
    return Response.json({...data,today},{headers});
  } catch {return Response.json({error:"Não foi possível consultar os títulos atuais."},{status:503,headers});}
}
