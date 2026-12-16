import { parseReceivables } from "./receivables-csv";
import { unzipSync } from "fflate";

export const SECTORS = {
  financeiro: { label: "💲 Financeiro", backup: "financeiro" },
  producao: { label: "🏭 Produção e OS", backup: "producao" },
  logistica: { label: "🚚 Logística e Veículos", backup: "logistica" }
};
const normalize = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function sectorMatch(title) {
  const t = normalize(title);
  if (t === "financeiro" || t === "arthur financeiro") return "financeiro";
  if (["producao e os", "arthur producao e os"].includes(t)) return "producao";
  if (["logistica e veiculos", "arthur logistica e veiculos"].includes(t)) return "logistica";
  return "";
}
function safeMessages(messages) {
  return messages.filter((m) => ["user", "assistant"].includes(m?.role) && typeof m.text === "string" && m.text.trim())
    .map((m) => { if (m.text.length > 200000) throw new Error("Uma mensagem excede 200.000 caracteres. Importe-a em partes."); return { role: m.role, text: m.text, date: typeof m.date === "string" ? m.date.slice(0, 40) : "" }; });
}
function fromConversation(chat) {
  const chain = []; const seen = new Set(); let node = chat.current_node;
  while (node && chat.mapping?.[node] && !seen.has(node)) {
    seen.add(node); chain.push(chat.mapping[node]); node = chat.mapping[node].parent;
  }
  return safeMessages(chain.reverse().flatMap(({ message: m }) => {
    if (m?.channel && m.channel !== "final") return [];
    const role = m?.author?.role;
    const text = Array.isArray(m?.content?.parts) ? m.content.parts.filter((p) => typeof p === "string").join("\n") : m?.content?.text || "";
    const date = typeof m?.create_time === "number" && Number.isFinite(m.create_time) ? new Date(m.create_time * 1000).toISOString() : "";
    return [{ role, text, date }];
  }));
}
export async function readSyncFile(file) {
  if (file.size > 150 * 1024 * 1024) throw new Error("O arquivo deve ter até 150 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const candidates = []; const receivables = [];
  function addBackup(raw, sector) {
    if (!raw || !Array.isArray(raw.messages)) return;
    const messages = safeMessages(raw.messages);
    if (messages.length) candidates.push({ sector, title: SECTORS[sector].label, source: raw.source || "", messages });
  }
  function addExports(raw) {
    if (!Array.isArray(raw)) return;
    for (const chat of raw) {
      const sector = sectorMatch(chat?.title);
      if (!sector || !chat.mapping) continue;
      const id = String(chat.id || chat.conversation_id || "");
      if (!/^[a-zA-Z0-9-]+$/.test(id)) continue;
      const messages = fromConversation(chat);
      if (messages.length) candidates.push({ sector, title: chat.title, source: "https://chatgpt.com/c/" + id, messages });
    }
  }
  const decode = (b) => JSON.parse(new TextDecoder().decode(b));
  function addCsv(b, name) {
    let text;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(b); }
    catch { text = new TextDecoder("windows-1252").decode(b); }
    receivables.push(parseReceivables(text, name));
  }
  if (/\.zip$/i.test(file.name)) {
    let total = 0;
    const selected = unzipSync(bytes, { filter: (entry) => {
      const backup = /^historicos\/(financeiro|producao|logistica)\.json$/.test(entry.name);
      const exported = /^(?:[^/]+\/)?conversations(?:-\d+)?\.json$/i.test(entry.name);
      const csv = /^documentos_originais\/financeiro\/Contas a receber por vencimento\(\d{8}-\d{6}\)\.csv$/i.test(entry.name);
      if (!backup && !exported && !csv) return false;
      total += entry.originalSize;
      if (entry.originalSize > 80 * 1024 * 1024 || total > 150 * 1024 * 1024) throw new Error("Histórico descompactado excede o limite.");
      return true;
    } });
    for (const [name, content] of Object.entries(selected)) {
      const backup = /^historicos\/(financeiro|producao|logistica)\.json$/.exec(name);
      if (backup) addBackup(decode(content), backup[1]);
      else if (/\.csv$/i.test(name)) addCsv(content, name.split("/").pop());
      else addExports(decode(content));
    }
  } else if (/\.csv$/i.test(file.name)) addCsv(bytes, file.name);
  else if (/\.json$/i.test(file.name)) addExports(decode(bytes));
  else throw new Error("Selecione o ZIP do Arthur ou o JSON de conversas do ChatGPT.");
  if (!candidates.length && !receivables.length) throw new Error("Nenhum dos três chats ou CSV financeiro reconhecido. Use a importação manual para indicar o setor.");
  return { candidates, receivables };
}
export function prepareMessages(messages) {
  const seen = new Map();
  return messages.map((m) => {
    const key = JSON.stringify([m.role, m.text]);
    const occurrence = seen.get(key) || 0;
    seen.set(key, occurrence + 1);
    return { ...m, occurrence };
  });
}
export function batches(messages) {
  const result = []; let batch = [], size = 0;
  for (const m of messages) {
    const n = new TextEncoder().encode(JSON.stringify(m)).length;
    if (batch.length && (size + n > 900000 || batch.length >= 30)) { result.push(batch); batch = []; size = 0; }
    batch.push(m); size += n;
  }
  if (batch.length) result.push(batch);
  return result;
}
