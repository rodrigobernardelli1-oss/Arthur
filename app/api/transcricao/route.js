import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const maxDuration = 60;
const MAX = 4 * 1024 * 1024;
const formats = { "audio/webm": "webm", "audio/mp4": "mp4", "audio/ogg": "ogg", "audio/wav": "wav", "audio/mpeg": "mp3", "audio/x-m4a": "m4a" };
const reply = (status, body) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  const key = process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY_2;
  if (!url || !anon || !key) return reply(503, { error: "Configure o Supabase e a chave OpenAI para transcrição." });
  const token = request.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
  if (!token) return reply(401, { error: "Entre novamente no Arthur." });
  const mime = (request.headers.get("content-type") || "").split(";")[0].toLowerCase();
  if (!formats[mime]) return reply(415, { error: "Formato de áudio não suportado." });
  if (Number(request.headers.get("content-length")) > MAX) return reply(413, { error: "Áudio muito grande." });
  try {
    const supabase = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) return reply(401, { error: "Sessão expirada. Entre novamente." });
    const reader = request.body?.getReader();
    if (!reader) return reply(400, { error: "Áudio vazio." });
    const chunks = []; let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX) { await reader.cancel(); return reply(413, { error: "Áudio muito grande." }); }
      chunks.push(value);
    }
    if (!size) return reply(400, { error: "Áudio vazio." });
    const form = new FormData();
    form.append("file", new Blob(chunks, { type: mime }), "gravacao." + formats[mime]);
    form.append("model", "whisper-1");
    form.append("language", "pt");
    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST", headers: { Authorization: "Bearer " + key }, body: form, signal: AbortSignal.timeout(50000)
    });
    if (!response.ok) return reply(502, { error: "A OpenAI não conseguiu transcrever o áudio. Confira a chave, os créditos e o acesso à API." });
    const result = await response.json();
    if (!result.text?.trim()) return reply(422, { error: "Nenhuma fala foi identificada. Tente novamente." });
    return reply(200, { text: result.text });
  } catch {
    return reply(503, { error: "Falha temporária na transcrição. Tente novamente." });
  }
}
