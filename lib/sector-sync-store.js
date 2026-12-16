import { supabase } from "./supabase";
import { prepareMessages, batches } from "./sector-sync";

function openDb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("arthur-sector-sync", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("stages");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function operation(mode, user, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("stages", mode === "get" ? "readonly" : "readwrite");
    const store = tx.objectStore("stages");
    const r = mode === "get" ? store.get(user) : mode === "delete" ? store.delete(user) : store.put(value, user);
    tx.oncomplete = () => { db.close(); resolve(r.result); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error("Falha no armazenamento local.")); };
  });
}
export async function currentUser() {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data?.session?.user) throw new Error("Entre novamente no Arthur.");
  return data.session.user.id;
}
export const getStage = (user) => operation("get", user);
export const putStage = (user, stage) => operation("put", user, stage);
export const removeStage = (user) => operation("delete", user);

let running = null;
export function runSavedSync(force = false, progress = () => {}) {
  if (running) return running;
  running = perform(force, progress).finally(() => { running = null; });
  return running;
}
async function perform(force, progress) {
  const user = await currentUser();
  const stage = await getStage(user);
  if (!stage || (!force && (!stage.auto || stage.done))) return null;
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || auth?.user?.id !== user) throw new Error("Sessão expirada. Entre novamente.");
  const results = [];
  for (const file of stage.receivables || []) {
    progress("Conferindo " + file.name + "…");
    const found = await supabase.from("contas_receber_fotografias").select("id", { count: "exact", head: true }).eq("fonte_arquivo", file.name);
    if (found.error) throw new Error(found.error.message);
    if (found.count) { results.push(file.name + " · já existente, preservado."); continue; }
    const { error } = await supabase.from("contas_receber_fotografias").insert(file.rows);
    if (error) throw new Error(error.message);
    const check = await supabase.from("contas_receber_fotografias").select("id", { count: "exact", head: true }).eq("fonte_arquivo", file.name);
    if (check.error) throw new Error("Arquivo gravado, mas a contagem não pôde ser verificada.");
    results.push(file.name + " · " + check.count + " linhas no banco.");
  }
  for (const candidate of stage.candidates || []) {
    const messages = prepareMessages(candidate.messages);
    let added = 0, duplicates = 0;
    for (const batch of batches(messages)) {
      progress("Sincronizando " + candidate.title + "…");
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData?.session?.access_token) throw new Error("Sessão expirada.");
      const response = await fetch("/api/sincronizar-historicos", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + sessionData.session.access_token },
        body: JSON.stringify({ sector: candidate.sector, source: candidate.source || "", messages: batch })
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) throw new Error(result?.error || "Falha ao sincronizar o histórico.");
      added += result.inserted; duplicates += result.duplicates;
    }
    results.push(candidate.title + " · " + added + " partes novas, " + duplicates + " já existentes.");
  }
  const latest = await getStage(user);
  if (latest?.id === stage.id) await putStage(user, { ...stage, done: true, results, syncedAt: new Date().toISOString() });
  return results;
}
