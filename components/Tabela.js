"use client";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
const brKey = (s) => { const m = String(s || "").match(/(\d\d)\/(\d\d)\/(\d{4})(?:\s+(\d\d):(\d\d))?/); return m ? m[3] + m[2] + m[1] + (m[4] || "00") + (m[5] || "00") : ""; };
const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
// tabela: nome no Supabase | colunas: [campo, rotulo] | foto: campo que identifica a fotografia (opcional)
// somar: campo numérico a totalizar | vencido: campo de data (YYYY-MM-DD) para destacar vencidos em relação à data-base
export default function Tabela({ tabela, colunas, foto, somar, vencido, ordem }) {
  const [linhas, setLinhas] = useState([]); const [erro, setErro] = useState(""); const [busca, setBusca] = useState(""); const [sel, setSel] = useState("");
  useEffect(() => {
    supabase.from(tabela).select("*").order(ordem || "id").range(0, 999).then(({ data, error }) => {
      if (error) { setErro(error.message); return; }
      setLinhas(data || []);
      if (foto) { const f = [...new Set((data || []).map((r) => r[foto]))].sort((a, b) => brKey(b).localeCompare(brKey(a))); setSel(f[0] || ""); }
    });
  }, [tabela]);
  const fotos = useMemo(() => (foto ? [...new Set(linhas.map((r) => r[foto]))].sort((a, b) => brKey(b).localeCompare(brKey(a))) : []), [linhas]);
  const vis = useMemo(() => {
    const q = busca.toLowerCase();
    return linhas.filter((r) => (!foto || r[foto] === sel) && (!q || colunas.some(([k]) => String(r[k] ?? "").toLowerCase().includes(q))));
  }, [linhas, busca, sel]);
  const dataBase = sel ? brKey(sel).slice(0, 8) : "";
  const total = somar ? vis.reduce((s, r) => s + Number(r[somar] || 0), 0) : null;
  if (erro) return <div className="erro">Erro ao ler "{tabela}": {erro}</div>;
  return (
    <div>
      <div className="bar">
        {foto && (<select value={sel} onChange={(e) => setSel(e.target.value)}>{fotos.map((f) => <option key={f}>{f}</option>)}</select>)}
        <input placeholder="Buscar…" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>
      {foto && <div className="aviso">Dados históricos: fotografia de {sel}. Não é a situação de hoje. Vencimento destacado em relação a essa data, sem confirmar atraso real.</div>}
      <div className="wrap"><table>
        <thead><tr>{colunas.map(([k, n]) => <th key={k}>{n}</th>)}</tr></thead>
        <tbody>{vis.map((r) => (
          <tr key={r.id}>{colunas.map(([k]) => (
            <td key={k} className={vencido && k === vencido && r[k] && r[k].replaceAll("-", "") < dataBase ? "venc" : ""}>{k === somar ? brl(r[k]) : String(r[k] ?? "")}</td>))}</tr>))}
        </tbody></table></div>
      <div className="tot">{vis.length} registro(s){total !== null ? " · Total: " + brl(total) : ""}{linhas.length >= 1000 ? " · mostrando os primeiros 1.000" : ""}</div>
    </div>
  );
}
