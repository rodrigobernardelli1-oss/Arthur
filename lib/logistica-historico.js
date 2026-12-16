"use client";
import { supabase } from "./supabase";
import { batches, prepareMessages } from "./sector-sync";

export const LOG_FOLDER = "🚚 Logística e Veículos";
export const LOG_TITLE = "🚚 Logística e Veículos · Histórico ChatGPT";
function validSource(s) {
  try {
    const u = new URL(s);
    return u.protocol === "https:" && u.hostname === "chatgpt.com" && !u.port && !u.username && !u.password &&
      /^\/(?:c|g\/[^/]+\/c)\/[a-zA-Z0-9-]+$/.test(u.pathname) ? u.origin + u.pathname : "";
  } catch { return ""; }
}
async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}
function uuid(h) {
  return h.slice(0,8)+"-"+h.slice(8,12)+"-4"+h.slice(13,16)+"-a"+h.slice(17,20)+"-"+h.slice(20,32);
}
export async function readLogisticsFile(file) {
  if (file.size > 20 * 1024 * 1024) throw new Error("Selecione o JSON de Logística de até 20 MB.");
  const raw = JSON.parse(await file.text());
  const source = validSource(raw.source);
  if (!source || !Array.isArray(raw.messages) || !raw.messages.length || raw.messages.length > 10000)
    throw new Error("O arquivo deve conter source e messages do histórico de Logística.");
  const messages = raw.messages.filter(m => ["user","assistant"].includes(m.role) && typeof m.text === "string" && m.text.trim());
  if (!messages.length || messages.some(m => m.text.length > 200000)) throw new Error("Mensagens inválidas.");
  return { source, captured: raw.captured_at || "", messages };
}
export async function importLogistics(data, progress) {
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user) throw new Error("Entre novamente no Arthur.");
  const uid = auth.user.id;
  const { data: session } = await supabase.auth.getSession();
  const token = session?.session?.access_token;
  if (!token) throw new Error("Sessão expirada.");
  const source = validSource(data.source);
  if (!source) throw new Error("Origem inválida.");
  const id = uuid(await digest(uid + "|logistica|" + source.split("/").pop()));
  const { error: chatError } = await supabase.from("arthur_conversas").upsert({
    id, usuario_id: uid, titulo: LOG_TITLE, pasta: LOG_FOLDER, atualizado_em: new Date().toISOString()
  }, { onConflict: "id", ignoreDuplicates: true });
  if (chatError) throw new Error("Não consegui preparar a conversa: " + chatError.message);
  const prepared = prepareMessages(data.messages);
  let completed = 0;
  for (const batch of batches(prepared)) {
    const res = await fetch("/api/sincronizar-historicos", { method: "POST", headers: {
      "Content-Type": "application/json", Authorization: "Bearer " + token
    }, body: JSON.stringify({ sector: "logistica", source, messages: batch }) });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(payload.error || "Falha ao salvar na base de conhecimento.");
    completed += batch.length;
    progress("Base de conhecimento · " + completed + "/" + prepared.length);
  }
  const base = Number.isFinite(Date.parse(data.captured)) ? Date.parse(data.captured) : Date.now();
  for (let start=0; start<prepared.length; start+=25) {
    const batch = await Promise.all(prepared.slice(start,start+25).map(async (m, j) => {
      const index = start+j;
      const request = await digest(JSON.stringify([uid,source,m.role,m.text,m.occurrence]));
      return { usuario_id: uid, conversa_id: id, request_id: "logistica-import-" + request, papel: m.role, conteudo: m.text,
        anexo: { origem: "ChatGPT", sourceUrl: source, importacao_historico: true, ordem: index,
          data_original: m.date || null, captura: data.captured || null },
        criado_em: new Date(base + index).toISOString() };
    }));
    const { error } = await supabase.from("arthur_mensagens").upsert(batch, { onConflict: "request_id,papel", ignoreDuplicates: true });
    if (error) throw new Error("Não consegui salvar a conversa: " + error.message);
    progress("Conversa · " + Math.min(start+25,prepared.length) + "/" + prepared.length);
  }
  return id;
}
export async function loadLogistics() {
  const { data: chats, error } = await supabase.from("arthur_conversas").select("id,titulo,atualizado_em")
    .eq("pasta", LOG_FOLDER).eq("titulo", LOG_TITLE).order("atualizado_em", { ascending: false });
  if (error) throw new Error(error.message);
  const messages = [];
  for (const chat of chats || []) {
    for (let offset=0;;offset+=500) {
      const { data, error: e } = await supabase.from("arthur_mensagens").select("id,papel,conteudo,anexo,criado_em")
        .eq("conversa_id", chat.id).order("criado_em").order("id").range(offset,offset+499);
      if (e) throw new Error(e.message);
      messages.push(...(data || []).map(m => ({ ...m, chatId: chat.id })));
      if (!data || data.length < 500) break;
    }
  }
  return { chats: chats || [], messages };
}
