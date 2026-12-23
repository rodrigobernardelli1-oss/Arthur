import {timingSafeEqual} from "node:crypto";
import {admin,createBackup,dayAt,previousDay} from "../../../../lib/backup-arthur.js";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=300;
export async function GET(request){
 const secret=process.env.CRON_SECRET,auth=request.headers.get("authorization")||"";
 const expected="Bearer "+(secret||"");
 if(!secret||Buffer.byteLength(auth)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(auth),Buffer.from(expected)))return Response.json({error:"Acesso negado."},{status:401});
 const user=process.env.ARTHUR_BACKUP_USER_ID||"";
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user))
  return Response.json({error:"Configure ARTHUR_BACKUP_USER_ID para a conta autorizada."},{status:503});
 const closing=new URL(request.url).pathname.endsWith("/fechar");
 const today=dayAt(),day=closing?previousDay(today):today;
 try{
  const db=admin();
  const {data,error}=await db.auth.admin.getUserById(user);
  if(error||!data.user)return Response.json({error:"Conta configurada indisponível."},{status:503});
  const backup=await createBackup(db,user,day,"geral",true,db);
  return Response.json({data:day,completo:backup.completo},{status:backup.completo?200:503});
 }catch{return Response.json({error:"Backup automático não concluído.",data:day},{status:503});}
}
