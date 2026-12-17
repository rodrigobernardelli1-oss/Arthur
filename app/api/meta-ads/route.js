import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { dateParams } from "../../../lib/meta-management";

export const dynamic = "force-dynamic";

const VERSION = (process.env.META_GRAPH_VERSION || "v27.0").replace(/^\/?/, "");

function parseMetaError(payload, status) {
  const detail = payload?.error?.error_user_msg || payload?.error?.message || "A Meta não forneceu detalhes.";
  const code = payload?.error?.code ? " (código " + payload.error.code + ")" : "";
  return new Error("Meta API" + code + ": " + detail + " [HTTP " + status + "]");
}

async function metaGet(path, params, token) {
  const url = new URL("https://graph.facebook.com/" + VERSION + "/" + path.replace(/^\//, ""));
  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  url.searchParams.set("access_token", token);
  const response = await fetch(url.toString(), { cache: "no-store", headers: { Accept: "application/json" } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error) throw parseMetaError(payload, response.status);
  return payload;
}

// A Meta pagina campanhas e insights. Nunca devolvemos a URL de paginação ao cliente.
async function metaAll(path, params, token) {
  const first = await metaGet(path, params, token);
  const data = [...(first.data || [])];
  let next = first.paging?.next;
  const seen = new Set();
  while (next) {
    const url = new URL(next);
    if (url.origin !== "https://graph.facebook.com" || seen.has(url.pathname + "?" + (url.searchParams.get("after") || "")) || seen.size >= 100)
      throw new Error("A paginação da Meta excedeu o limite ou retornou uma página inválida. Reduza o período.");
    seen.add(url.pathname + "?" + (url.searchParams.get("after") || ""));
    url.searchParams.set("access_token", token);
    const response = await fetch(url.toString(), { cache: "no-store", headers: { Accept: "application/json" } });
    const page = await response.json().catch(() => ({}));
    if (!response.ok || page.error) throw parseMetaError(page, response.status);
    data.push(...(page.data || []));
    next = page.paging?.next;
  }
  return { data };
}

function parseMoney(value) {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed / 100 : null;
}

function cleanAccountId(value) {
  return String(value || "").trim().replace(/^act_/i, "");
}

export async function GET(request) {
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const reply = (error, status) => NextResponse.json({ connected: false, error }, { status, headers: { "Cache-Control": "no-store" } });
  if (!url || !anon) return reply("Supabase não configurado.", 503);
  if (!bearer) return reply("Entre novamente no Arthur.", 401);
  try {
    const db = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.auth.getUser(bearer);
    if (error || !data?.user) return reply("Sessão expirada. Entre novamente.", 401);
  } catch { return reply("Não foi possível validar a sessão.", 503); }
  const token = String(process.env.META_ACCESS_TOKEN || "").trim();
  const accountId = cleanAccountId(process.env.META_AD_ACCOUNT_ID);
  if (!token || !accountId) {
    return NextResponse.json({
      connected: false,
      missing: [!token ? "META_ACCESS_TOKEN" : null, !accountId ? "META_AD_ACCOUNT_ID" : null].filter(Boolean)
    }, { headers: { "Cache-Control": "no-store" } });
  }

  const requestUrl = new URL(request.url);
  let dates;
  try { dates = dateParams(requestUrl); } catch(e) { return reply(e.message, 400); }
  const datePreset = requestUrl.searchParams.get("range") || "today";
  const base = "act_" + accountId;

  try {
    const [accountResult, insightsResult, dailyResult, campaignResult] = await Promise.all([
      metaGet(base, { fields: "id,name,currency,account_status", limit: 1 }, token),
      metaAll(base + "/insights", {
        level: "campaign",
        ...dates,
        fields: "campaign_id,campaign_name,impressions,reach,clicks,ctr,cpc,spend,actions,action_values,frequency",
        limit: 250
      }, token),
      metaGet(base + "/insights", {
        level: "account",
        ...dates,
        time_increment: 1,
        fields: "date_start,date_stop,impressions,clicks,ctr,spend,actions,action_values",
        limit: 100
      }, token),
      metaAll(base + "/campaigns", {
        fields: "id,name,status,effective_status,daily_budget,lifetime_budget",
        limit: 250
      }, token)
    ]);

    const optionalAccount = {};
    const optionalFields = ["is_prepay_account", "balance", "amount_spent", "spend_cap"];
    await Promise.all(optionalFields.map(async (field) => {
      try {
        const result = await metaGet(base, { fields: field }, token);
        optionalAccount[field] = field === "is_prepay_account" ? (typeof result[field] === "boolean" ? result[field] : null) : parseMoney(result[field]);
      } catch {
        optionalAccount[field] = null;
      }
    }));

    const campaignDetails = new Map((campaignResult.data || []).map((item) => [String(item.id), item]));
    const campaignIds = new Set();
    const campaigns = (insightsResult.data || []).map((row) => {
      const id = String(row.campaign_id || "");
      campaignIds.add(id);
      const details = campaignDetails.get(id) || {};
      return {
        id,
        name: row.campaign_name || details.name || "Campanha sem nome",
        status: details.status || null,
        effective_status: details.effective_status || details.status || null,
        daily_budget: parseMoney(details.daily_budget),
        lifetime_budget: parseMoney(details.lifetime_budget),
        impressions: Number(row.impressions || 0),
        reach: Number(row.reach || 0),
        clicks: Number(row.clicks || 0),
        ctr: Number(row.ctr || 0),
        cpc: Number(row.cpc || 0),
        spend: Number(row.spend || 0),
        frequency: Number(row.frequency || 0),
        actions: row.actions || [],
        action_values: row.action_values || []
      };
    });
    for (const item of campaignResult.data || []) {
      if (campaignIds.has(String(item.id))) continue;
      campaigns.push({
        id: String(item.id),
        name: item.name || "Campanha sem nome",
        status: item.status || null,
        effective_status: item.effective_status || item.status || null,
        daily_budget: parseMoney(item.daily_budget),
        lifetime_budget: parseMoney(item.lifetime_budget),
        impressions: 0, reach: 0, clicks: 0, ctr: 0, cpc: 0, spend: 0, frequency: 0, actions: [], action_values: []
      });
    }

    const accountRow = accountResult || {};
    return NextResponse.json({
      connected: true,
      range: datePreset,
      account: {
        id: accountRow.id || accountId,
        name: accountRow.name || "Conta de anúncios Meta",
        currency: accountRow.currency || "BRL",
        account_status: accountRow.account_status ?? null,
        account_status_label: accountRow.account_status === 1 ? "Ativa" : accountRow.account_status === 2 ? "Desativada" : accountRow.account_status === 3 ? "Pendente" : "Status Meta",
        ...optionalAccount
      },
      campaigns,
      daily: (dailyResult.data || []).map((row) => ({
        date_start: row.date_start,
        spend: Number(row.spend || 0),
        impressions: Number(row.impressions || 0),
        clicks: Number(row.clicks || 0),
        ctr: Number(row.ctr || 0),
        actions: row.actions || [],
        action_values: row.action_values || []
      })),
      fetched_at: new Date().toISOString()
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error?.message || "Não consegui acessar a conta Meta.";
    const status = /código 190|invalid oauth|expired.*token|token.*expired/i.test(message) ? 401 : 502;
    return NextResponse.json({
      connected: false,
      error: status === 401
        ? "O token da Meta está inválido ou expirou. Gere um token válido com ads_read e atualize META_ACCESS_TOKEN na Vercel."
        : message
    }, { status, headers: { "Cache-Control": "no-store" } });
  }
}
