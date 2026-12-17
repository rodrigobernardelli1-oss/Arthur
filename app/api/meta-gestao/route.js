import { NextResponse } from "next/server";
import { accountId, dateParams, graph, graphPages, mayManage, sessionUser } from "../../../lib/meta-management";

export const dynamic="force-dynamic";
export const maxDuration=60;
const reply=(body,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
const levels={campaign:{edge:"campaigns",ids:"campaign_id,campaign_name",fields:"id,name,status,effective_status,daily_budget,lifetime_budget"},
  adset:{edge:"adsets",ids:"campaign_id,campaign_name,adset_id,adset_name",fields:"id,name,status,effective_status,campaign_id,daily_budget,lifetime_budget"},
  ad:{edge:"ads",ids:"campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name",fields:"id,name,status,effective_status,campaign_id,adset_id"}};
export async function GET(request) {
  const user=await sessionUser(request);
  if(!user) return reply({error:"Entre novamente no Arthur."},401);
  const account=accountId(), url=new URL(request.url), level=url.searchParams.get("level") || "campaign", cfg=levels[level];
  if(!/^\d+$/.test(account) || !cfg) return reply({error:"Conta ou nível inválido."},400);
  let dates;
  try {dates=dateParams(url);} catch(e){return reply({error:e.message},400);}
  try {
    const [objects,insights,accountInfo]=await Promise.all([
      graphPages("act_"+account+"/"+cfg.edge,{fields:cfg.fields,limit:250}),
      graphPages("act_"+account+"/insights",{level, ...dates,fields:cfg.ids+",spend,impressions,reach,frequency,clicks,ctr,cpc,cpm,actions,action_values",limit:250}),
      graph("act_"+account,{fields:"currency"})
    ]);
    const key=level+"_id";
    const map=new Map(insights.map(row=>[String(row[key]),row]));
    const rows=objects.map(obj=>({...obj,insight:map.get(String(obj.id)) || null}));
    return reply({rows,currency:accountInfo.currency || null,canManage:mayManage(user.id),userId:user.id,updatedAt:new Date().toISOString()});
  } catch(e){return reply({error:e.message || "Falha ao consultar a Meta."},502);}
}
export async function POST(request) {
  const user=await sessionUser(request);
  if(!user) return reply({error:"Entre novamente no Arthur."},401);
  if(!mayManage(user.id)) return reply({error:"Seu usuário não está autorizado a gerenciar anúncios."},403);
  const account=accountId();
  if(!/^\d+$/.test(account)) return reply({error:"Conta Meta inválida."},503);
  let body;
  try { body=await request.json(); } catch {return reply({error:"Pedido inválido."},400);}
  const {level,id,action,value,budgetType,expected}=body || {};
  if(!levels[level] || !/^\d+$/.test(String(id || ""))) return reply({error:"Objeto inválido."},400);
  if(action!=="status" && action!=="budget") return reply({error:"Ação inválida."},400);
  if(action==="status" && !["ACTIVE","PAUSED"].includes(value)) return reply({error:"Status inválido."},400);
  if(action==="budget" && (level==="ad" || !["daily_budget","lifetime_budget"].includes(budgetType) ||
    !Number.isSafeInteger(value) || value<=0)) return reply({error:"Orçamento inválido."},400);
  try {
    const fields=level==="ad"?"id,account_id,status":"id,account_id,status,daily_budget,lifetime_budget";
    const current=await graph(String(id),{fields});
    if(String(current.account_id)!==account) return reply({error:"Objeto fora da conta autorizada."},403);
    if(["ARCHIVED","DELETED"].includes(current.status)) return reply({error:"Objeto arquivado ou excluído."},409);
    let params;
    if(action==="status") {
      if(expected!==current.status) return reply({error:"O status mudou. Atualize e tente novamente."},409);
      params={status:value};
    } else {
      const info=await graph("act_"+account,{fields:"currency"});
      if(info.currency!=="BRL") return reply({error:"Edição de orçamento habilitada apenas para contas em BRL."},400);
      if(!current[budgetType] || Number(current[budgetType])<=0) return reply({error:"Este objeto não possui esse tipo de orçamento. Confira a campanha ou conjunto responsável."},409);
      if(String(current[budgetType])!==String(expected)) return reply({error:"O orçamento mudou. Atualize e tente novamente."},409);
      params={[budgetType]:value};
    }
    const result=await graph(String(id),params,"POST");
    if(result.success!==true) return reply({error:"A Meta não confirmou a alteração. Atualize para conferir."},502);
    return reply({success:true});
  } catch(e) {return reply({error:e.message || "A Meta recusou a alteração."},502);}
}
