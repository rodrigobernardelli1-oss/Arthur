import { supabase } from "./supabase";
export async function pushRequest(action,subscription,preferences,scenario) {
  const {data}=await supabase.auth.getSession();
  if (!data?.session) throw new Error("Entre novamente no Arthur.");
  const response=await fetch("/api/push/subscription",{method:"POST",headers:{
    "Content-Type":"application/json",Authorization:"Bearer "+data.session.access_token
  },body:JSON.stringify({action,subscription:subscription.toJSON(),preferences,scenario}),
    signal:AbortSignal.timeout(20000)});
  const body=await response.json();
  if (!response.ok) throw new Error(body.error||"Não foi possível configurar as notificações.");
  return body;
}
export function publicKeyBytes(value) {
  const base64=(value+"=".repeat((4-value.length%4)%4)).replace(/-/g,"+").replace(/_/g,"/");
  return Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
}
export async function currentSubscription() {
  if (!("serviceWorker" in navigator)) return null;
  const registration=await navigator.serviceWorker.getRegistration("/");
  return registration ? registration.pushManager.getSubscription() : null;
}
export async function removePushOnLogout() {
  try {
    const sub=await currentSubscription();
    if (!sub) return;
    try { await pushRequest("remove",sub); } finally { await sub.unsubscribe(); }
  } catch {}
}

export async function broadcastPushTest(scenario) {
  const {data}=await supabase.auth.getSession();
  if (!data?.session) throw new Error("Entre novamente no Arthur.");
  const response=await fetch("/api/push/subscription",{method:"POST",headers:{
    "Content-Type":"application/json",Authorization:"Bearer "+data.session.access_token
  },body:JSON.stringify({action:"test_all",scenario}),signal:AbortSignal.timeout(60000)});
  const body=await response.json();
  if (!response.ok) throw new Error(body.error||"Não foi possível enviar o teste.");
  return body;
}
export async function sendRealBoletos() {
  const {data}=await supabase.auth.getSession();
  if (!data?.session) throw new Error("Entre novamente no Arthur.");
  const response=await fetch("/api/push/subscription",{method:"POST",headers:{
    "Content-Type":"application/json",Authorization:"Bearer "+data.session.access_token
  },body:JSON.stringify({action:"real_boletos"}),signal:AbortSignal.timeout(120000)});
  const body=await response.json();
  if(!response.ok)throw new Error(body.error||"Não foi possível enviar os boletos.");
  return body;
}
