"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

const TYPES = [
  ["saldo_inicial", "Saldo inicial"], ["conta_pagar", "Conta a pagar"],
  ["conta_receber", "Conta a receber"], ["salario", "Salário"],
  ["retirada", "Retirada"], ["entrada_caixa", "Entrada de caixa"], ["saida_caixa", "Saída de caixa"]
];
const inputStyle = { background: "#0f1722", color: "#e6edf3", border: "1px solid #33445c", borderRadius: 7, padding: "9px 10px", font: "inherit", width: "100%" };
const money = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const date = (v) => v ? new Date(`${v}T12:00:00`).toLocaleDateString("pt-BR") : "—";

export default function FinanceiroAtual() {
  const [rows, setRows] = useState([]);
  const [cash, setCash] = useState([]);
  const [form, setForm] = useState({ tipo: "conta_pagar", descricao: "", favorecido: "", valor: "", vencimento: "", status: "aberto", conta_bancaria: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const [ledger, balances] = await Promise.all([
      supabase.from("financeiro_lancamentos").select("id,tipo,descricao,favorecido,valor,vencimento,data_movimento,status,conta_bancaria,criado_em").order("criado_em", { ascending: false }).limit(100),
      supabase.from("v_arthur_saldo_caixa").select("conta_bancaria,saldo,atualizado_ate").order("conta_bancaria")
    ]);
    if (ledger.error) {
      const missing = ["42P01", "PGRST205", "PGRST204"].includes(ledger.error.code);
      setReady(!missing); setError(missing ? "A estrutura nova ainda não está no Supabase. Aplique a migração SQL para ativar lançamentos atuais e memória permanente." : ledger.error.message);
    } else { setReady(true); setRows(ledger.data || []); setCash(balances.error ? [] : balances.data || []); }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function submit(event) {
    event.preventDefault();
    if (!form.descricao.trim() || Number(form.valor) <= 0) { setError("Informe uma descrição e um valor maior que zero."); return; }
    setSaving(true); setError("");
    const { error: saveError } = await supabase.from("financeiro_lancamentos").insert({
      tipo: form.tipo, descricao: form.descricao.trim(), favorecido: form.favorecido.trim() || null,
      valor: Number(form.valor), vencimento: form.vencimento || null, status: form.status,
      conta_bancaria: form.conta_bancaria.trim() || null, origem: "Módulo Financeiro Arthur 3.0"
    });
    if (saveError) setError(saveError.message);
    else { setForm({ tipo: "conta_pagar", descricao: "", favorecido: "", valor: "", vencimento: "", status: "aberto", conta_bancaria: "" }); await load(); }
    setSaving(false);
  }

  async function changeStatus(row, status) {
    const { error: updateError } = await supabase.from("financeiro_lancamentos").update({ status, data_movimento: status === "pago" || status === "recebido" ? new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }) : undefined }).eq("id", row.id);
    if (updateError) setError(updateError.message); else await load();
  }

  return <section style={{ marginBottom: 22, padding: 16, border: "1px solid #2a3b52", borderRadius: 10, background: "#111a27", color: "#e6edf3" }}>
    <h2 style={{ margin: "0 0 5px", fontSize: 20 }}>Financeiro atual</h2>
    <p style={{ margin: "0 0 14px", color: "#9fb0c3", fontSize: 13 }}>Lançamentos novos, saldo calculado e histórico preservado. Os dados abaixo ficam separados das fotografias antigas.</p>
    {!ready && <div style={{ padding: 12, marginBottom: 12, background: "#332c18", borderRadius: 8, color: "#f4d887" }}>{error}</div>}
    {cash.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>{cash.map((c) => <div key={c.conta_bancaria || "sem-conta"} style={{ padding: "9px 12px", border: "1px solid #33445c", borderRadius: 8 }}><div style={{ color: "#9fb0c3", fontSize: 12 }}>{c.conta_bancaria || "Conta não informada"}</div><strong>{money(c.saldo)}</strong><div style={{ color: "#8295ab", fontSize: 11 }}>atualizado até {date(c.atualizado_ate)}</div></div>)}</div>}
    {ready && <>
      <form onSubmit={submit} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))", gap: 9, marginBottom: 14 }}>
        <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })} style={inputStyle}>{TYPES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select>
        <input placeholder="Descrição" value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} style={inputStyle} />
        <input placeholder="Favorecido / funcionário" value={form.favorecido} onChange={(e) => setForm({ ...form, favorecido: e.target.value })} style={inputStyle} />
        <input type="number" min="0.01" step="0.01" placeholder="Valor (R$)" value={form.valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} style={inputStyle} />
        <input type="date" aria-label="Vencimento" value={form.vencimento} onChange={(e) => setForm({ ...form, vencimento: e.target.value })} style={inputStyle} />
        <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} style={inputStyle}><option value="aberto">Em aberto</option><option value="pago">Pago (informado)</option><option value="recebido">Recebido</option><option value="confirmado">Confirmado</option></select>
        <input placeholder="Banco / conta" value={form.conta_bancaria} onChange={(e) => setForm({ ...form, conta_bancaria: e.target.value })} style={inputStyle} />
        <button disabled={saving} style={{ border: 0, borderRadius: 7, padding: 10, background: "#2f6fed", color: "white", cursor: "pointer" }}>{saving ? "Salvando…" : "Adicionar lançamento"}</button>
      </form>
      {error && ready && <div role="alert" style={{ color: "#ff9b9b", margin: "6px 0 12px" }}>{error}</div>}
      <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760, fontSize: 13 }}><thead><tr>{["Tipo / descrição", "Favorecido", "Valor", "Vencimento", "Status", "Conta", "Ação"].map((h) => <th key={h} style={{ textAlign: "left", padding: 9, borderBottom: "1px solid #33445c", color: "#b8c7d9" }}>{h}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={r.id}>{<><td style={{ padding: 9, borderBottom: "1px solid #243247" }}>{TYPES.find(([v]) => v === r.tipo)?.[1] || r.tipo}<br/><span style={{ color: "#9fb0c3" }}>{r.descricao}</span></td><td style={{ padding: 9, borderBottom: "1px solid #243247" }}>{r.favorecido || "—"}</td><td style={{ padding: 9, borderBottom: "1px solid #243247" }}>{money(r.valor)}</td><td style={{ padding: 9, borderBottom: "1px solid #243247" }}>{date(r.vencimento)}</td><td style={{ padding: 9, borderBottom: "1px solid #243247" }}>{r.status}</td><td style={{ padding: 9, borderBottom: "1px solid #243247" }}>{r.conta_bancaria || "—"}</td><td style={{ padding: 9, borderBottom: "1px solid #243247" }}>{["aberto", "confirmado"].includes(r.status) && <button onClick={() => changeStatus(r, r.tipo === "conta_receber" || r.tipo === "entrada_caixa" ? "recebido" : "pago")} style={{ border: 0, borderRadius: 6, padding: "6px 8px", background: "#245d50", color: "white", cursor: "pointer" }}>Marcar pago/recebido</button>}</td></>}</tr>)}{!loading && rows.length === 0 && <tr><td colSpan="7" style={{ padding: 14, color: "#9fb0c3" }}>Nenhum lançamento atual cadastrado.</td></tr>}</tbody></table></div>
      {loading && <div style={{ color: "#9fb0c3", padding: 10 }}>Carregando lançamentos…</div>}
    </>}
  </section>;
}
