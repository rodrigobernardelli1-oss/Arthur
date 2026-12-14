import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!supabaseUrl || !anonKey || !token) {
    return Response.json({ error: "Sessão ou configuração do Supabase indisponível." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  const supabase = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) {
    return Response.json({ error: "Sessão inválida ou expirada." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  const geminiKeys = [
    process.env.GOOGLE_GEMINI_API_KEY, process.env.GOOGLE_GEMINI_API_KEY_2, process.env.GOOGLE_GEMINI_API_KEY_3,
    process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_2, process.env.GEMINI_API_KEY_3
  ].filter(Boolean);
  const openaiKeys = [process.env.OPENAI_API_KEY, process.env.OPENAI_API_KEY_2].filter(Boolean);
  const gatewayEnabled = process.env.ENABLE_PAID_AI_GATEWAY === "true" && Boolean(process.env.AI_GATEWAY_API_KEY);

  return Response.json({
    providers: {
      gemini: { configured: geminiKeys.length > 0, keyCount: new Set(geminiKeys).size },
      openai: { configured: openaiKeys.length > 0, keyCount: new Set(openaiKeys).size },
      vercelGateway: { configured: gatewayEnabled }
    },
    creditBalance: null,
    creditBalanceNote: "As APIs configuradas não disponibilizam o saldo restante por esta aplicação. Consulte o painel de cobrança de cada provedor."
  }, { headers: { "Cache-Control": "no-store" } });
}
