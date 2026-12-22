import { createClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { timingSafeEqual } from "node:crypto";

export const defaults={due:true,leadDays:7,daily:false,lowBalance:false,threshold:0,showAmounts:false,
  boletoLeadVersion:1,boletoEnabled:true,boletoDays:[1,2,3,4,5],boletoHours:[8,14],boletoLead:[3,5,7],boletoOverdue:true,boletoToday:true,boletoDetails:true};
const numbers=(v,allowed,fallback)=>Array.isArray(v)?[...new Set(v.map(Number).filter(n=>allowed.includes(n)))].sort((a,b)=>a-b):fallback;
export function preferences(input={}) {
  const n=Number(input.threshold);
  return {due:input.due!==false,leadDays:[0,1,2,3,5,7].includes(Number(input.leadDays))?Number(input.leadDays):7,
    daily:input.daily===true,lowBalance:input.lowBalance===true,
    threshold:Number.isFinite(n)&&n>=0?Math.min(n,1000000000):0,showAmounts:input.showAmounts===true,
    boletoEnabled:input.boletoEnabled!==false,
    boletoDays:numbers(input.boletoDays,[0,1,2,3,4,5,6],defaults.boletoDays),
    boletoHours:numbers(input.boletoHours,Array.from({length:24},(_,i)=>i),defaults.boletoHours),
    boletoLeadVersion:1,boletoLead:numbers(input.boletoLeadVersion===1?input.boletoLead:[...new Set([...(Array.isArray(input.boletoLead)?input.boletoLead:[]),...defaults.boletoLead])],[1,2,3,5,7,10,15,30],defaults.boletoLead),
    boletoOverdue:input.boletoOverdue!==false,boletoToday:input.boletoToday!==false,boletoDetails:input.boletoDetails!==false};
}
// Resolve a URL do projeto no servidor. Chaves JWT legadas contêm a referência do projeto.
export function supabaseServerUrl() {
  const configured=process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  if (configured) return configured;
  try {
    const token=process.env.SUPABASE_SERVICE_ROLE_KEY || "";
    const claims=JSON.parse(Buffer.from(token.split(".")[1] || "", "base64url").toString("utf8"));
    if (claims.role==="service_role" && /^[a-z0-9]{15,30}$/.test(claims.ref || "")) return "https://"+claims.ref+".supabase.co";
  } catch {}
  return null;
}
export function pushConfig() {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.CRON_SECRET && supabaseServerUrl());
}
export function adminClient() {
  if (!pushConfig()) throw new Error("Push configuration missing");
  return createClient(supabaseServerUrl(),process.env.SUPABASE_SERVICE_ROLE_KEY,
    {auth:{persistSession:false,autoRefreshToken:false}});
}
export async function authenticatedUser(request) {
  const token=request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return null;
  const client=adminClient();
  const {data,error}=await client.auth.getUser(token);
  return error?null:data.user;
}
export function validSubscription(s) {
  if (!s || typeof s.endpoint!=="string" || s.endpoint.length>2048 ||
      typeof s.keys?.p256dh!=="string" || typeof s.keys?.auth!=="string" ||
      !/^[A-Za-z0-9_-]{80,100}$/.test(s.keys.p256dh) || !/^[A-Za-z0-9_-]{16,32}$/.test(s.keys.auth)) return false;
  try {
    const u=new URL(s.endpoint), h=u.hostname.toLowerCase();
    return u.protocol==="https:" && !u.username && !u.password && (!u.port || u.port==="443") &&
      (h==="fcm.googleapis.com" || h==="updates.push.services.mozilla.com" ||
       h==="push.services.mozilla.com" || h==="web.push.apple.com" ||
       h.endsWith(".push.apple.com") || h.endsWith(".notify.windows.com"));
  } catch { return false; }
}
export async function sendPush(subscription,payload) {
  if (!validSubscription(subscription)) throw new Error("Invalid subscription");
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "https://arthur-khaki-nine.vercel.app",
    process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY);
  return webpush.sendNotification(subscription,JSON.stringify(payload),{TTL:3600,timeout:15000});
}
export function secretMatches(header,secret) {
  if (!secret || !header) return false;
  const a=Buffer.from(header),b=Buffer.from("Bearer "+secret);
  return a.length===b.length && timingSafeEqual(a,b);
}
export function localDay() {
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const get=t=>parts.find(p=>p.type===t)?.value;
  return get("year")+"-"+get("month")+"-"+get("day");
}
export function addDays(day,n) {
  const d=new Date(day+"T12:00:00Z"); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10);
}
export function money(n) { return Number(n).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}); }
