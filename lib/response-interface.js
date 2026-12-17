import { supabase } from "./supabase";

const storageKey = (userId) => "arthur-response-ui:" + userId;
export function readLocalResponseMeta(userId) {
  if (!userId || typeof window === "undefined") return {};
  try { return JSON.parse(window.localStorage.getItem(storageKey(userId)) || "{}"); } catch { return {}; }
}
function writeLocal(userId, values) {
  try { window.localStorage.setItem(storageKey(userId), JSON.stringify(values)); } catch {}
}
export function removeConversationResponseMeta(userId, conversationId) {
  if (!userId) return;
  const local = readLocalResponseMeta(userId);
  writeLocal(userId, Object.fromEntries(Object.entries(local).filter(([, value]) => value.conversationId !== conversationId)));
}
export async function loadResponseMeta(userId) {
  const local = readLocalResponseMeta(userId);
  const remote = {};
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase.from("arthur_resposta_interface").select("request_id,conversa_id,dados")
      .eq("usuario_id", userId).range(offset, offset + 499);
    if (error) return local;
    for (const row of data || []) remote[row.request_id] = { ...row.dados, conversationId: row.conversa_id };
    if (!data || data.length < 500) break;
  }
  for (const [id, value] of Object.entries(local)) {
    if (value.pending && (!remote[id] || (value.updatedAt || 0) >= (remote[id].updatedAt || 0))) {
      const { error } = await supabase.from("arthur_resposta_interface").upsert({
        usuario_id: userId, request_id: id, conversa_id: value.conversationId, dados: { ...value, pending: false }
      }, { onConflict: "usuario_id,request_id" });
      remote[id] = { ...value, pending: !!error };
    } else if (!remote[id]) remote[id] = value;
  }
  writeLocal(userId, remote);
  return remote;
}
export async function saveResponseMeta(userId, requestId, conversationId, patch) {
  if (!userId || !requestId || !conversationId) return false;
  const local = readLocalResponseMeta(userId);
  const value = { ...local[requestId], ...patch, conversationId, updatedAt: Date.now(), pending: true };
  local[requestId] = value;
  writeLocal(userId, local);
  const { error } = await supabase.from("arthur_resposta_interface").upsert({
    usuario_id: userId, request_id: requestId, conversa_id: conversationId, dados: { ...value, pending: false }
  }, { onConflict: "usuario_id,request_id" });
  if (!error) {
    const latest = readLocalResponseMeta(userId);
    if (latest[requestId]?.updatedAt === value.updatedAt) {
      latest[requestId] = { ...value, pending: false };
      writeLocal(userId, latest);
    }
  }
  return !error;
}
