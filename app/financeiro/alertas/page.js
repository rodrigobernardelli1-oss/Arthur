"use client";
import { useEffect, useState } from "react";
import Shell from "../../../components/Shell";
import { supabase } from "../../../lib/supabase";
const date=d=>d?.split("-").reverse().join("/")||"—";
const money=v=>Number(v).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
export default function Alertas() {
  const [data,setData]=useState(null),[error,setError]=useState(""),[loading,setLoading]=useState(true);
  async function load() {
    setLoading(true);setError("");
    try {
      const {data:s}=await supabase.auth.getSession();
      if (!s.session) throw new Error("Entre novamente no Arthur.");
      const r=await fetch("/api/financeiro/alertas",{headers:{Authorization:"Bearer "+s.session.access_token},cache:"no-store"});
      const body=await r.json();
      if (!r.ok) throw new Error(body.error||"Falha na consulta.");
      setData(body);
    } catch(e) {setError(e.message);} finally {setLoading(false);}
  }
  useEffect(()=>{void load();},[]);
  return <Shell titulo="🔔 Alertas financeiros" sub="Títulos em aberto vencidos, de hoje e dos próximos 7 dias.">
    <p><a href="/financeiro">Voltar ao financeiro</a> · <button onClick={()=>void load()} disabled={loading}>Atualizar</button></p>
    {loading && <p>Consultando títulos…</p>}{error && <p role="alert">{error}</p>}
    {data && <>
      <p>Referência {date(data.today)} · 🔴 {data.over} vencidos · 🟡 {data.today ? data.rows.filter(r=>r.vencimento===data.today).length : 0} hoje · 📅 {data.up} próximos</p>
      {!data.available && <p>Nenhum título financeiro foi cadastrado nas fontes consultadas. Importe as contas a pagar ou registre os títulos no financeiro.</p>}
      {data.uncertain>0 && <p>🔎 {data.uncertain} título(s) com status ou duplicidade precisam de conferência.</p>}
      <div style={{overflowX:"auto"}}><table><thead><tr>{["Vencimento","Fornecedor","Documento","Valor","Situação"].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{data.rows.map((r,i)=><tr key={r.source+":"+r.id+":"+i}><td>{date(r.vencimento)}</td><td>{r.fornecedor}</td><td>{r.documento||"—"}</td><td>{money(r.valor)}</td><td>{r.vencimento<data.today?"🔴 Vencido":r.vencimento===data.today?"🟡 Hoje":"📅 A vencer"}</td></tr>)}</tbody></table></div>
    </>}
  </Shell>;
}
