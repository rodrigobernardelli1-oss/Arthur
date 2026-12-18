import { createClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { timingSafeEqual } from "node:crypto";

export const defaults={due:true,leadDays:1,daily:false,lowBalance:false,threshold:0,showAmounts:false};
export function preferences(input={}) {
  const n=Number(input.threshold);
  return {due:input.due!==false,leadDays:[0,1,2,3,7].includes(Number(input.leadDays))?Number(input.leadDays):1,
    daily:input.daily===true,lowBalance:input.lowBalance===true,
    threshold:Number.isFinite(n)&&n>=0?Math.min(n,1000000000):0,showAmounts:input.showAmounts===true};
}
export function pushConfig() {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.CRON_SECRET && process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}
export function adminClient() {
  if (!pushConfig()) throw new Error("Push configuration missing");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,
    {auth:{persistSession:false,autoRefreshToken:false}});
}
export async function authenticatedUser(request) {
  const token=request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return null;
  const client=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {auth:{persistSession:false,autoRefreshToken:false}});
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
