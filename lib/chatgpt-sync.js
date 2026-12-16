export const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export async function hash(value) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}
export function uuid(value) {
  const h = value.slice(0, 32).split("");
  h[12] = "4"; h[16] = "8";
  const s = h.join("");
  return [s.slice(0, 8), s.slice(8, 12), s.slice(12, 16), s.slice(16, 20), s.slice(20)].join("-");
}
export async function messageIds(user, source, messages) {
  const occurrences = new Map();
  const ids = [];
  for (const m of messages) {
    const fingerprint = await hash(JSON.stringify([m.role, m.text, m.files]));
    const occurrence = occurrences.get(fingerprint) || 0;
    occurrences.set(fingerprint, occurrence + 1);
    ids.push("chatgpt:" + await hash([user, source, fingerprint, occurrence].join("|")));
  }
  return ids;
}
function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("arthur-chatgpt-sync", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("pending");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function pendingOperation(mode, id, value) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("pending", mode === "get" ? "readonly" : "readwrite");
    const store = tx.objectStore("pending");
    const req = mode === "get" ? store.get(id) : mode === "put" ? store.put(value, id) : store.delete(id);
    tx.oncomplete = () => { db.close(); resolve(req.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
}
export async function checkUpdates(supabase, data) {
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth?.user) throw new Error("Entre novamente no Arthur.");
  const user = auth.user.id;
  const id = uuid(await hash("chatgpt-conversation-v1|" + user + "|" + data.source));
  const { data: chat, error: chatError } = await supabase.from("arthur_conversas").select("id").eq("id", id).eq("usuario_id", user).maybeSingle();
  if (chatError) throw chatError;
  if (!chat) return { id, user, exists: false, count: data.messages.length };
  const ids = await messageIds(user, data.source, data.messages);
  const found = new Set();
  for (let i = 0; i < ids.length; i += 100) {
    const { data: rows, error: readError } = await supabase.from("arthur_mensagens").select("request_id")
      .eq("usuario_id", user).eq("conversa_id", id).in("request_id", ids.slice(i, i + 100));
    if (readError) throw readError;
    (rows || []).forEach((r) => found.add(r.request_id));
  }
  return { id, user, exists: true, count: ids.filter((v) => !found.has(v)).length };
}
