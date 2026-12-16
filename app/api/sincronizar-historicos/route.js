import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { CHATGPT_SECTORS } from "../../../lib/chatgpt-import";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const hash = (s) => createHash("sha256").update(s, "utf8").digest("hex");
const uuid = (h) => h.slice(0, 8) + "-" + h.slice(8, 12) + "-4" + h.slice(13, 16) + "-a" + h.slice(17, 20) + "-" + h.slice(20, 32);
const reply = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
function validSource(value) {
  if (!value) return "";
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || !["chatgpt.com", "chat.openai.com"].includes(u.hostname) || u.port || u.username || u.password ||
      !/^\/(?:c|g\/[^/]+\/c)\/[a-zA-Z0-9-]+\/?$/.test(u.pathname)) return null;
    return "https://chatgpt.com" + u.pathname.replace(/\/$/, "");
  } catch { return null; }
}
async function readBody(request) {
  const max = 2000000;
  if (Number(request.headers.get("content-length")) > max || !request.body) throw new Error("limit");
  const reader = request.body.getReader(); const chunks = []; let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel(); throw new Error("limit"); }
    chunks.push(Buffer.from(value));
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
function split(text) {
  const parts = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + 12000, text.length);
    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
    parts.push(text.slice(start, end)); start = end;
  }
  return parts;
}
export async function POST(request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  const token = request.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
  if (!url || !key) return reply({ error: "Supabase não configurado." }, 503);
  if (!token) return reply({ error: "Entre no Arthur." }, 401);
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: "Bearer " + token } } });
  try {
    const { data: auth, error: authError } = await db.auth.getUser(token);
    if (authError || !auth?.user) return reply({ error: "Sessão expirada." }, 401);
    let input;
    try { input = await readBody(request); } catch { return reply({ error: "Lote inválido ou muito grande." }, 400); }
    const sector = Object.hasOwn(CHATGPT_SECTORS, input?.sector) ? CHATGPT_SECTORS[input.sector] : null;
    const source = validSource(input?.source || "");
    const messages = input?.messages;
    if (!sector || source === null || !Array.isArray(messages) || !messages.length || messages.length > 30 ||
      messages.some((m) => !["user", "assistant"].includes(m?.role) || typeof m.text !== "string" || !m.text.trim() ||
        m.text.length > 200000 || !Number.isInteger(m.occurrence) || m.occurrence < 0)) {
      return reply({ error: "Setor, origem ou mensagens inválidos." }, 400);
    }
    const rows = [];
    for (const m of messages) {
      const identity = hash(JSON.stringify(["sector-sync-v1", input.sector, source ? source.split("/").pop() : "manual", m.role, m.text, m.occurrence]));
      const parts = split(m.text);
      const date = typeof m.date === "string" ? m.date.slice(0, 40) : "";
      for (let index = 0; index < parts.length; index++) {
        const id = uuid(hash(identity + ":" + index));
        const title = "ChatGPT · " + sector.label + " · " + identity.slice(0, 12) + " · " + (index + 1) + "/" + parts.length;
        const origin = "Origem: " + (source || "Importação manual") + "\nPapel: " + m.role +
          (date ? "\nData original informada: " + date : "") + "\nParte " + (index + 1) + "/" + parts.length +
          "\nRegistro histórico. Verifique a data e a fonte operacional antes de usar como situação atual.";
        rows.push({ id, empresa_id: "MEGA_SUL", titulo: title, modulo: sector.folder,
          arquivo_nome: "ChatGPT · sincronização de histórico", conteudo: origin + "\n\n" + parts[index],
          search_text: title + "\n" + origin + "\n" + parts[index], criado_por: auth.user.id, ativo: true });
      }
    }
    let inserted = 0;
    for (let i = 0; i < rows.length; i += 200) {
      const { data, error } = await db.from("arthur_base_conhecimento").upsert(rows.slice(i, i + 200), { onConflict: "id", ignoreDuplicates: true }).select("id");
      if (error) return reply({ error: "Falha ao gravar na base de conhecimento. Confira as permissões do Supabase." }, 500);
      inserted += data?.length || 0;
    }
    return reply({ inserted, duplicates: rows.length - inserted });
  } catch { return reply({ error: "Não foi possível sincronizar este lote." }, 503); }
}
