import { createClient } from "@supabase/supabase-js";

export const graphVersion = () => /^v\d+\.\d+$/.test(process.env.META_GRAPH_VERSION || "") ? process.env.META_GRAPH_VERSION : "v27.0";
export const accountId = () => String(process.env.META_AD_ACCOUNT_ID || "").trim().replace(/^act_/i,"");
export const metaToken = () => String(process.env.META_ACCESS_TOKEN || "").trim();
export const mayManage = id => String(process.env.META_MANAGEMENT_USER_IDS || "").split(",").map(x=>x.trim()).filter(Boolean).includes(id);
export async function sessionUser(request) {
  const bearer=request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL, anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!bearer || !url || !anon) return null;
  try {
    const db=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data,error}=await db.auth.getUser(bearer);
    return error ? null : data?.user || null;
  } catch { return null; }
}
export async function graph(path, params={}, method="GET") {
  const token=metaToken();
  if (!token) throw new Error("Configure META_ACCESS_TOKEN.");
  const url=new URL("https://graph.facebook.com/"+graphVersion()+"/"+path);
  const values=new URLSearchParams();
  for(const [k,v] of Object.entries(params)) if(v!==undefined && v!==null) values.set(k,String(v));
  values.set("access_token",token);
  const response=await fetch(method==="GET" ? url+"?"+values : url, {
    method,cache:"no-store",headers:method==="GET"?{Accept:"application/json"}:{"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json"},
    ...(method==="GET"?{}:{body:values})
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok || data.error) {
    const e=new Error(data.error?.error_user_msg || data.error?.message || "Falha na API da Meta.");
    e.metaCode=data.error?.code; throw e;
  }
  return data;
}
export async function graphPages(path,params) {
  const first=await graph(path,params), rows=[...(first.data || [])], seen=new Set();
  let next=first.paging?.next;
  while(next) {
    const url=new URL(next), after=url.searchParams.get("after");
    if(url.origin!=="https://graph.facebook.com" || !after || seen.has(after) || seen.size>=100) throw new Error("Paginação da Meta incompleta. Reduza o período.");
    seen.add(after);
    const page=await graph(path,{...params,after});
    rows.push(...(page.data || [])); next=page.paging?.next;
  }
  return rows;
}
export function dateParams(url) {
  const range=url.searchParams.get("range") || "today";
  const presets=new Set(["today","yesterday","last_7d","last_30d","this_month"]);
  if(presets.has(range)) return {date_preset:range};
  if(range!=="custom") throw new Error("Período inválido.");
  const since=url.searchParams.get("since"),until=url.searchParams.get("until");
  const valid=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||"") && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
  if(!valid(since)||!valid(until)||since>until) throw new Error("Informe datas válidas.");
  return {time_range:JSON.stringify({since,until})};
}
