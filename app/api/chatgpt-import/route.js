import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { CHATGPT_SECTORS, CHATGPT_IMPORT_LIMIT } from "../../../lib/chatgpt-import";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };
const reply = (body, status = 200) => Response.json(body, { status, headers });
const digest = (text) => createHash("sha256").update(text, "utf8").digest("hex");

function uuidFromHash(hex) {
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function sourceLink(value) {
  if (!value) return "";
  if (value.length > 500) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !["chatgpt.com", "chat.openai.com"].includes(url.hostname) || url.port || url.username || url.password) return null;
    if (!/^\/(?:c|g\/[^/]+\/c)\/[a-zA-Z0-9-]+\/?$/.test(url.pathname)) return null;
    return `https://chatgpt.com${url.pathname.replace(/\/$/, "")}`;
  } catch { return null; }
}

function splitText(text) {
  const parts = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + 12000, text.length);
    if (end < text.length) {
      const newline = text.lastIndexOf("\n", end - 1);
      if (newline > start + 6000) end = newline + 1;
      if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--;
    }
    parts.push(text.slice(start, end));
    start = end;
  }
  return parts;
}

async function readBody(request) {
  const max = 2100000;
  if (Number(request.headers.get("content-length")) > max) throw new Error("limit");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("body");
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel(); throw new Error("limit"); }
    chunks.push(Buffer.from(value));
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function POST(request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  const token = request.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
  if (!url || !key) return reply({ error: "Supabase não configurado." }, 503);
  if (!token) return reply({ error: "Entre no Arthur para importar." }, 401);

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
  try {
    const { data: auth, error: authError } = await supabase.auth.getUser(token);
    if (authError || !auth?.user) return reply({ error: "Sessão expirada. Entre novamente." }, 401);
    let input;
    try { input = await readBody(request); }
    catch { return reply({ error: "Conteúdo inválido ou acima do limite de importação." }, 400); }

    const sector = typeof input?.sector === "string" && Object.hasOwn(CHATGPT_SECTORS, input.sector) ? CHATGPT_SECTORS[input.sector] : null;
    const content = typeof input?.content === "string" ? input.content.trim() : "";
    const link = sourceLink(typeof input?.sourceUrl === "string" ? input.sourceUrl.trim() : "");
    if (!sector || !content || content.length > CHATGPT_IMPORT_LIMIT || link === null || input?.reviewed !== true) {
      return reply({ error: "Confira o setor, o link e o conteúdo antes de salvar." }, 400);
    }

    const revision = digest(JSON.stringify(["chatgpt-import-v1", input.sector, link, content]));
    const parts = splitText(content);
    const rows = parts.map((part, index) => {
      const title = `ChatGPT · ${sector.label} · ${revision.slice(0, 8)} · ${index + 1}/${parts.length}`;
      const source = `Origem informada: conversa ChatGPT de ${sector.label}${link ? `\nLink informado: ${link}` : ""}\nVersão: ${revision}\nParte ${index + 1} de ${parts.length}\nConteúdo importado pelo usuário. Confira a data e a fonte antes de usar como posição atual.`;
      return {
        id: uuidFromHash(digest(`${revision}:${index}`)), empresa_id: "MEGA_SUL",
        titulo: title, modulo: sector.folder, arquivo_nome: "ChatGPT · importação de conversa",
        conteudo: `${source}\n\n${part}`, search_text: `${title}\n${source}\n${part}`,
        criado_por: auth.user.id, ativo: true
      };
    });
    const { data, error } = await supabase.from("arthur_base_conhecimento")
      .upsert(rows, { onConflict: "id", ignoreDuplicates: true }).select("id");
    if (error) return reply({ error: "Não foi possível salvar na base de conhecimento. Confira a configuração da migração 05 e as permissões do Supabase." }, 500);
    const inserted = data?.length || 0;
    return reply({ inserted, duplicates: rows.length - inserted, parts: rows.length });
  } catch {
    return reply({ error: "Falha ao acessar o Supabase. Tente novamente." }, 503);
  }
}
