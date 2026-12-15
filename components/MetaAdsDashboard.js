"use client";

import { useEffect, useMemo, useState } from "react";
import Shell from "./Shell";

const RANGES = [
  ["today", "Hoje"],
  ["yesterday", "Ontem"],
  ["last_7d", "Últimos 7 dias"],
  ["last_30d", "Últimos 30 dias"],
  ["this_month", "Este mês"]
];

const brl = (value, currency = "BRL") => Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: currency || "BRL" });
const number = (value) => Number(value || 0).toLocaleString("pt-BR");
const percent = (value) => Number(value || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "%";

function actionValue(actions, types) {
  for (const type of types) {
    const found = (actions || []).find((item) => item.action_type === type);
    if (found) return Number(found.value || 0);
  }
  return 0;
}

function purchases(row) {
  return actionValue(row.actions, ["purchase", "omni_purchase", "offsite_conversion.fb_pixel_purchase", "onsite_conversion.purchase"]);
}

function purchaseValue(row) {
  return actionValue(row.action_values, ["purchase", "omni_purchase", "offsite_conversion.fb_pixel_purchase", "onsite_conversion.purchase"]);
}

function MetaMark() {
  return <svg aria-hidden="true" viewBox="0 0 64 40" className="meta-mark"><path d="M7 28c5 10 12 10 20-4l10-16c6-9 14-7 20 2 7 11 2 25-7 25-6 0-10-6-14-14L28 8C19-5 9 1 5 9c-3 5-3 13 2 19Z" fill="none" stroke="url(#metaBlue)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"/><defs><linearGradient id="metaBlue" x1="0" y1="0" x2="64" y2="40"><stop stopColor="#0866FF"/><stop offset="1" stopColor="#44B3FF"/></linearGradient></defs></svg>;
}

export default function MetaAdsDashboard() {
  const [range, setRange] = useState("last_7d");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [daysAhead, setDaysAhead] = useState(7);
  const [availableFunds, setAvailableFunds] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");

  useEffect(() => {
    try { setAvailableFunds(window.localStorage.getItem("arthur-meta-available-funds") || ""); } catch {}
  }, []);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/meta-ads?range=" + encodeURIComponent(range), { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não consegui consultar a Meta.");
      setData(result);
      setUpdatedAt(new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }));
    } catch (e) {
      setError(e.message || "Falha ao carregar as campanhas.");
      setData(null);
    } finally { setLoading(false); }
  }

  useEffect(() => { load(); }, [range]);

  function changeAvailableFunds(value) {
    setAvailableFunds(value);
    try { window.localStorage.setItem("arthur-meta-available-funds", value); } catch {}
  }

  const campaigns = data?.campaigns || [];
  const daily = data?.daily || [];
  const account = data?.account || {};
  const currency = account.currency || "BRL";

  const filteredCampaigns = useMemo(() => campaigns.filter((campaign) => {
    const textMatch = !query || String(campaign.name || "").toLowerCase().includes(query.toLowerCase());
    const status = String(campaign.effective_status || campaign.status || "").toLowerCase();
    const statusMatch = statusFilter === "all" || (statusFilter === "active" ? status === "active" : status !== "active");
    return textMatch && statusMatch;
  }), [campaigns, query, statusFilter]);

  const totals = useMemo(() => campaigns.reduce((sum, row) => {
    sum.spend += Number(row.spend || 0);
    sum.impressions += Number(row.impressions || 0);
    sum.clicks += Number(row.clicks || 0);
    sum.purchases += purchases(row);
    sum.revenue += purchaseValue(row);
    return sum;
  }, { spend: 0, impressions: 0, clicks: 0, purchases: 0, revenue: 0 }), [campaigns]);

  const ctr = totals.impressions ? totals.clicks / totals.impressions * 100 : 0;
  const roas = totals.spend ? totals.revenue / totals.spend : 0;
  const rangeDays = range === "today" || range === "yesterday" ? 1 : range === "last_30d" ? 30 : range === "this_month" ? new Date().getDate() : 7;
  const dailyBudget = campaigns.reduce((sum, row) => {
    const status = String(row.effective_status || row.status || "").toLowerCase();
    return sum + (status === "active" ? Number(row.daily_budget || 0) / 100 : 0);
  }, 0);
  const avgSpendDaily = daily.reduce((sum, row) => sum + Number(row.spend || 0), 0) / Math.max(1, rangeDays);
  const projectionDaily = dailyBudget || avgSpendDaily;
  const funds = Number(String(availableFunds).replace(",", ".")) || 0;
  const estimatedNeed = Math.max(0, projectionDaily * Number(daysAhead) - funds);
  const maxDailySpend = Math.max(1, ...daily.map((row) => Number(row.spend || 0)));

  return <Shell titulo="📣 Tráfego Pago" sub="Campanhas Meta, investimento, CTR e conversões em um só painel.">
    <div className="meta-ads-page">
      <section className="meta-hero">
        <div className="meta-hero-brand"><div className="meta-logo-box"><MetaMark /></div><div><strong>Central de campanhas</strong><span>Meta Ads · Facebook e Instagram</span></div></div>
        <div className="meta-controls">
          <select aria-label="Período do relatório" value={range} onChange={(event) => setRange(event.target.value)}>{RANGES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          <button type="button" className="meta-refresh" onClick={load} disabled={loading}>{loading ? "Atualizando…" : "↻ Atualizar"}</button>
        </div>
      </section>

      {!data?.connected && !loading && <section className="meta-connect-card">
        <div className="meta-connect-icon"><MetaMark /></div>
        <div className="meta-connect-copy"><span className="meta-eyebrow">VÍNCULO DA CONTA</span><h3>Conecte sua conta de anúncios</h3><p>O painel está pronto. Falta autorizar a leitura dos dados do Meta na Vercel.</p></div>
        <ol className="meta-connect-steps">
          <li><b>1</b><span>No Meta for Developers, crie um app empresarial e adicione o produto Marketing API.</span></li>
          <li><b>2</b><span>Gere um token de longa duração (preferencialmente de usuário do sistema) com <code>ads_read</code> e acesso à conta.</span></li>
          <li><b>3</b><span>Na Vercel, adicione <code>META_ACCESS_TOKEN</code> e <code>META_AD_ACCOUNT_ID</code> ao ambiente Production e faça redeploy.</span></li>
        </ol>
        <p className="meta-security-note">A integração consulta campanhas e relatórios em modo de leitura. O token fica somente no servidor; nunca o cole nesta página ou no chat.</p>
      </section>}

      {loading && <div className="meta-loading"><span className="meta-spinner" />Conectando aos dados das campanhas…</div>}
      {error && <div className="meta-error" role="alert">{error}</div>}

      {data?.connected && <>
        <section className="meta-account-strip">
          <div><span className="meta-live-dot" />Conectado</div><strong>{account.name || "Conta de anúncios"}</strong><span>ID {account.id}</span><span>{currency} · {data.account?.account_status_label || "Conta Meta"}</span>
          {updatedAt && <small>Atualizado {updatedAt}</small>}
        </section>

        <section className="meta-kpis">
          <article className="meta-kpi"><span>Investimento</span><strong>{brl(totals.spend, currency)}</strong><small>no período selecionado</small></article>
          <article className="meta-kpi"><span>CTR geral</span><strong>{percent(ctr)}</strong><small>{number(totals.clicks)} cliques · {number(totals.impressions)} impressões</small></article>
          <article className="meta-kpi"><span>Compras atribuídas</span><strong>{number(totals.purchases)}</strong><small>{brl(totals.revenue, currency)} em valor de compra registrado</small></article>
          <article className="meta-kpi"><span>ROAS de compra</span><strong>{roas ? roas.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "×" : "—"}</strong><small>receita de compra ÷ investimento</small></article>
        </section>

        <section className="meta-grid">
          <article className="meta-card meta-chart-card">
            <div className="meta-section-heading"><div><h3>Investimento por dia</h3><p>Gasto reportado pela Meta no período</p></div><span className="meta-chart-total">{brl(totals.spend, currency)}</span></div>
            {daily.length ? <div className="meta-chart-bars">{daily.map((row) => {
              const height = Math.max(5, Number(row.spend || 0) / maxDailySpend * 100);
              const day = String(row.date_start || "").slice(5);
              return <div className="meta-day-col" key={row.date_start}><div className="meta-day-bar-wrap"><div className="meta-day-bar" style={{ height: height + "%" }} title={brl(row.spend, currency)} /></div><small>{day}</small></div>;
            })}</div> : <div className="meta-empty-chart">Sem dados de gasto neste período.</div>}
          </article>

          <article className="meta-card meta-funds-card">
            <div className="meta-section-heading"><div><h3>Previsão de saldo para anúncios</h3><p>Estimativa baseada no ritmo de investimento</p></div><span className="meta-funds-mark">R$</span></div>
            {account.is_prepay_account ? <>
              <label className="meta-balance-label">Saldo pré-pago disponível conforme o Meta</label>
              <div className="meta-balance-input"><span>{currency}</span><input inputMode="decimal" type="number" min="0" step="0.01" value={availableFunds} onChange={(event) => changeAvailableFunds(event.target.value)} placeholder="Informe o saldo disponível" /></div>
              <div className="meta-estimate"><span>Estimativa de aporte para {daysAhead} dias</span><strong>{brl(estimatedNeed, currency)}</strong></div>
              <label className="meta-days-label">Planejar para <select value={daysAhead} onChange={(event) => setDaysAhead(Number(event.target.value))}><option value={3}>3 dias</option><option value={7}>7 dias</option><option value={15}>15 dias</option><option value={30}>30 dias</option></select></label>
              <small className="meta-footnote">Projeção com base nos orçamentos diários ativos ou, se ausentes, na média do período. Confirme o saldo no Gerenciador de Anúncios antes de adicionar crédito.</small>
            </> : <>
              <div className="meta-postpay"><strong>Conta pós-paga</strong><span>Acompanhe cobrança e forma de pagamento. Não é necessário calcular aporte de saldo pré-pago.</span></div>
              <div className="meta-estimate"><span>Saldo/fatura informado pela Meta</span><strong>{account.balance === null || account.balance === undefined ? "Indisponível" : brl(account.balance, currency)}</strong></div>
              {Number(account.spend_cap || 0) > 0 && <div className="meta-estimate"><span>Limite de gasto restante</span><strong>{brl(Math.max(0, Number(account.spend_cap) - Number(account.amount_spent || 0)), currency)}</strong></div>}
              <small className="meta-footnote">O campo de saldo da API da Meta pode representar valor devido. Ele não é tratado como crédito disponível para anúncios.</small>
            </>}
          </article>
        </section>

        <section className="meta-card meta-campaign-card">
          <div className="meta-section-heading meta-campaign-heading"><div><h3>Desempenho das campanhas</h3><p>Identifique campanhas com CTR, cliques e compras atribuídas.</p></div><div className="meta-campaign-filters">
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar campanha…" aria-label="Buscar campanha" />
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filtrar campanhas"><option value="all">Todas</option><option value="active">Ativas</option><option value="paused">Pausadas / outras</option></select>
          </div></div>
          <div className="meta-table-scroll"><table className="meta-campaign-table"><thead><tr><th>Campanha</th><th>Entrega</th><th>Investimento</th><th>CTR</th><th>Cliques</th><th>Compras</th><th>Valor compras</th><th>ROAS</th><th>Leitura</th></tr></thead><tbody>
            {filteredCampaigns.map((campaign) => {
              const spend = Number(campaign.spend || 0);
              const sales = purchases(campaign);
              const revenue = purchaseValue(campaign);
              const campaignRoas = spend ? revenue / spend : 0;
              const campaignCtr = Number(campaign.ctr || 0);
              const status = campaign.effective_status || campaign.status || "UNKNOWN";
              const active = String(status).toLowerCase() === "active";
              return <tr key={campaign.id}><td className="meta-campaign-name">{campaign.name || "Campanha sem nome"}</td><td><span className={"meta-status " + (active ? "active" : "paused")}>{String(status).replaceAll("_", " ")}</span></td><td>{brl(spend, currency)}</td><td><span className={"meta-ctr " + (campaignCtr >= 1.5 ? "good" : campaignCtr > 0 ? "review" : "")}>{percent(campaignCtr)}</span></td><td>{number(campaign.clicks)}</td><td>{sales ? <b className="meta-sale-count">{number(sales)}</b> : "—"}</td><td>{revenue ? brl(revenue, currency) : "—"}</td><td>{campaignRoas ? campaignRoas.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "×" : "—"}</td><td>{sales > 0 ? <span className="meta-result-tag sale">Gerando compras</span> : campaignCtr >= 1.5 ? <span className="meta-result-tag click">CTR ≥ 1,5%</span> : spend > 0 ? <span className="meta-result-tag review">Revisar resultado</span> : <span className="meta-result-tag neutral">Sem entrega</span>}</td></tr>;
            })}
            {!filteredCampaigns.length && <tr><td colSpan="9" className="meta-no-results">Nenhuma campanha encontrada neste período/filtro.</td></tr>}
          </tbody></table></div>
          <div className="meta-table-note">“Compras” usa os eventos de compra atribuídos e enviados ao Meta. CTR de 1,5% é apenas um sinal de triagem; o resultado depende do objetivo, público e posicionamento da campanha.</div>
        </section>
      </>}

      {data?.connected && data.daily.length === 0 && <div className="meta-empty-note">A conta conectou, mas a Meta não retornou dados para o período escolhido. Tente outro intervalo.</div>}
    </div>
    <style jsx>{`
      .meta-ads-page{display:flex;flex-direction:column;gap:15px;color:#e7edf5}
      .meta-hero,.meta-card,.meta-connect-card,.meta-account-strip{border:1px solid #253448;border-radius:15px;background:#111a27}
      .meta-hero{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 18px}
      .meta-hero-brand{display:flex;align-items:center;gap:12px}
      .meta-logo-box{width:48px;height:42px;display:grid;place-items:center;border-radius:12px;background:#eaf3ff}
      .meta-mark{width:34px;height:25px}
      .meta-hero-brand strong,.meta-hero-brand span{display:block}
      .meta-hero-brand strong{font-size:15px;font-weight:650}
      .meta-hero-brand span{margin-top:3px;color:#9aacc0;font-size:12px}
      .meta-controls{display:flex;gap:8px;align-items:center}
      .meta-controls select,.meta-campaign-filters select,.meta-campaign-filters input,.meta-days-label select{background:#0f1722;color:#e6edf3;border:1px solid #33445c;border-radius:9px;padding:9px 11px;font-size:12px}
      .meta-refresh{border:1px solid #40526b;border-radius:9px;background:#1c2939;color:#eaf1f9;padding:9px 12px;cursor:pointer;font-size:12px}
      .meta-refresh:disabled{opacity:.6;cursor:wait}
      .meta-connect-card{display:grid;grid-template-columns:auto minmax(0,1fr);gap:14px;padding:20px}
      .meta-connect-icon{width:54px;height:48px;display:grid;place-items:center;border-radius:13px;background:#eaf3ff}
      .meta-connect-copy h3{margin:4px 0;font-size:17px}
      .meta-connect-copy p,.meta-connect-copy .meta-eyebrow{margin:0;color:#9aacc0;font-size:12px}
      .meta-eyebrow{font-weight:700;letter-spacing:.08em}
      .meta-connect-steps{grid-column:1/-1;display:flex;flex-direction:column;gap:10px;margin:0;padding:0;list-style:none}
      .meta-connect-steps li{display:flex;align-items:flex-start;gap:10px;color:#c7d2df;font-size:12px;line-height:1.5}
      .meta-connect-steps b{width:22px;height:22px;flex:none;display:grid;place-items:center;border-radius:50%;background:#21344a;color:#a4ccff;font-size:11px}
      .meta-connect-steps code{background:#0c1420;border:1px solid #2b3b50;border-radius:5px;padding:2px 5px;color:#b8d9ff;font-size:11px}
      .meta-security-note{grid-column:1/-1;margin:0;color:#8598ad;font-size:11px}
      .meta-loading{display:flex;align-items:center;gap:10px;color:#adb9c7;font-size:12px;padding:12px 4px}
      .meta-spinner{width:15px;height:15px;border:2px solid #39485b;border-top-color:#86b7ff;border-radius:50%;animation:meta-spin .8s linear infinite}
      @keyframes meta-spin{to{transform:rotate(360deg)}}
      .meta-error{padding:11px 14px;border:1px solid #70404a;border-radius:10px;background:#2a1a20;color:#ffb5ba;font-size:12px}
      .meta-account-strip{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:10px 14px;color:#9aacc0;font-size:11px}
      .meta-account-strip strong{color:#e8eef5;font-size:12px}
      .meta-account-strip small{margin-left:auto;color:#8498ae}
      .meta-live-dot{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:6px;background:#55cb91;box-shadow:0 0 0 3px #55cb9120}
      .meta-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:11px}
      .meta-kpi{min-width:0;padding:15px 16px;border:1px solid #253448;border-radius:14px;background:#111a27}
      .meta-kpi span,.meta-kpi strong,.meta-kpi small{display:block}
      .meta-kpi span{color:#99aabd;font-size:11px}
      .meta-kpi strong{margin-top:8px;color:#f2f6fb;font-size:22px;letter-spacing:-.03em;font-weight:650}
      .meta-kpi small{margin-top:4px;color:#8193a8;font-size:10px;line-height:1.4}
      .meta-grid{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(300px,.8fr);gap:12px}
      .meta-card{min-width:0;padding:16px}
      .meta-section-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
      .meta-section-heading h3{margin:0;color:#eef3f8;font-size:14px;font-weight:650}
      .meta-section-heading p{margin:4px 0 0;color:#899db3;font-size:10.5px}
      .meta-chart-total{color:#dfe9f4;font-size:12px;font-weight:650}
      .meta-chart-bars{height:174px;display:flex;align-items:stretch;gap:6px;padding:14px 1px 0;overflow-x:auto}
      .meta-day-col{min-width:20px;flex:1;display:flex;flex-direction:column;align-items:center;gap:7px}
      .meta-day-bar-wrap{width:100%;height:132px;display:flex;align-items:flex-end;justify-content:center;border-bottom:1px solid #34465d;background:linear-gradient(180deg,transparent,#ffffff03)}
      .meta-day-bar{width:min(25px,72%);min-height:4px;border-radius:5px 5px 2px 2px;background:linear-gradient(180deg,#59b7ff,#1675ef);box-shadow:0 5px 13px #1675ef25}
      .meta-day-col small{color:#8295ab;font-size:9px;white-space:nowrap}
      .meta-empty-chart{height:150px;display:grid;place-items:center;color:#8598ad;font-size:12px}
      .meta-funds-mark{width:33px;height:33px;display:grid;place-items:center;border-radius:50%;background:#19382f;color:#77ddb0;font-size:11px;font-weight:700}
      .meta-balance-label{display:block;margin-top:17px;color:#9aacc0;font-size:10.5px}
      .meta-balance-input{display:flex;align-items:center;gap:8px;margin-top:7px;padding:8px 10px;border:1px solid #33445c;border-radius:10px;background:#0f1722;color:#a8b8ca;font-size:11px}
      .meta-balance-input input{width:100%;min-width:0;border:0;outline:0;background:transparent;color:#f1f4f8;font-size:15px}
      .meta-estimate{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:13px;padding:11px;border-radius:10px;background:#101e2d}
      .meta-estimate span{color:#9aacc0;font-size:10.5px}
      .meta-estimate strong{color:#e7f1fc;font-size:14px}
      .meta-days-label{display:flex;align-items:center;justify-content:space-between;gap:9px;margin-top:10px;color:#99aabd;font-size:10px}
      .meta-days-label select{padding:6px 8px}
      .meta-footnote{display:block;margin-top:10px;color:#788ca3;font-size:9.5px;line-height:1.5}
      .meta-postpay{display:flex;flex-direction:column;gap:5px;margin-top:18px;padding:12px;border:1px solid #2f465b;border-radius:10px;background:#101e2d}
      .meta-postpay strong{color:#bbd8f7;font-size:12px}
      .meta-postpay span{color:#96a8bb;font-size:10.5px;line-height:1.5}
      .meta-campaign-card{padding:16px}
      .meta-campaign-heading{align-items:center;flex-wrap:wrap;margin-bottom:13px}
      .meta-campaign-filters{display:flex;gap:7px;flex-wrap:wrap}
      .meta-campaign-filters input{min-width:190px}
      .meta-table-scroll{overflow:auto;border:1px solid #253448;border-radius:11px}
      .meta-campaign-table{width:100%;min-width:940px;border-collapse:collapse;font-size:10.5px}
      .meta-campaign-table th,.meta-campaign-table td{padding:10px 11px;text-align:left;border-bottom:1px solid #202d3d;white-space:nowrap}
      .meta-campaign-table th{position:sticky;top:0;background:#172335;color:#95a9c0;font-size:9px;text-transform:uppercase;letter-spacing:.055em}
      .meta-campaign-table td{color:#d6e0eb}
      .meta-campaign-name{max-width:210px;overflow:hidden;text-overflow:ellipsis;font-weight:600}
      .meta-status{display:inline-flex;border-radius:999px;padding:4px 7px;font-size:9px;text-transform:capitalize}
      .meta-status.active{background:#16382e;color:#74d8ad}
      .meta-status.paused{background:#2a2d34;color:#a6aab3}
      .meta-ctr.good{color:#61d3a2;font-weight:700}
      .meta-ctr.review{color:#f1c36b}
      .meta-sale-count{color:#73d9ad}
      .meta-result-tag{display:inline-flex;padding:4px 7px;border-radius:999px;font-size:9px}
      .meta-result-tag.sale{background:#16382e;color:#74d8ad}
      .meta-result-tag.click{background:#1b2e46;color:#91bfff}
      .meta-result-tag.review{background:#3b3020;color:#f0c777}
      .meta-result-tag.neutral{background:#272a31;color:#9da1ab}
      .meta-no-results{text-align:center!important;color:#8ea2b8!important;padding:22px!important}
      .meta-table-note,.meta-empty-note{margin-top:10px;color:#8598ad;font-size:10px;line-height:1.5}
      .meta-empty-note{padding:10px 13px;border:1px solid #34465d;border-radius:9px}
      @media(max-width:1050px){.meta-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.meta-grid{grid-template-columns:1fr}}
      @media(max-width:760px){.meta-hero{align-items:flex-start;flex-direction:column;padding:14px}.meta-controls{width:100%}.meta-controls select{flex:1;min-width:0}.meta-kpis{gap:8px}.meta-kpi{padding:12px}.meta-kpi strong{font-size:18px}.meta-kpi small{font-size:9px}.meta-card{padding:13px}.meta-connect-card{padding:15px}.meta-account-strip{gap:8px}.meta-account-strip small{width:100%;margin-left:0}.meta-campaign-filters{width:100%}.meta-campaign-filters input{flex:1;min-width:0}.meta-campaign-filters select{flex:1}.meta-chart-bars{gap:4px}.meta-day-col{min-width:17px}}
    `}</style>
  </Shell>;
}
