"use client";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
const brKey = (s) => {
  const v = String(s || "");
  const m = v.match(/(\d\d)\/(\d\d)\/(\d{4})(?:\s+(\d\d):(\d\d)(?::(\d\d))?)?/);
  if (m) return m[3] + m[2] + m[1] + (m[4] || "00") + (m[5] || "00") + (m[6] || "00");
  const iso = v.match(/(\d{4})-(\d\d)-(\d\d)/);
  return iso ? iso[1] + iso[2] + iso[3] + "000000" : "";
};
const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
// tabela: nome no Supabase | colunas: [campo, rotulo] | foto: campo que identifica a fotografia (opcional)
// somar: campo numérico a totalizar | vencido: campo de data (YYYY-MM-DD) para destacar vencidos em relação à data-base
export default function Tabela({ tabela, colunas, foto, somar, vencido, ordem }) {
  const [linhas, setLinhas] = useState([]); const [erro, setErro] = useState(""); const [busca, setBusca] = useState(""); const [sel, setSel] = useState("");
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const all = [];
        for (let offset = 0; ; offset += 1000) {
          let query = supabase.from(tabela).select("*").order(ordem || "id");
          if (ordem && ordem !== "id") query = query.order("id");
          const { data, error } = await query.range(offset, offset + 999);
          if (error) throw error;
          all.push(...(data || []));
          if (!data || data.length < 1000) break;
        }
        if (!active) return;
        setErro(""); setLinhas(all);
        if (foto) {
          const dates = [...new Set(all.map((r) => r[foto]).filter(Boolean))].sort((a, b) => brKey(b).localeCompare(brKey(a)));
          setSel((old) => dates.includes(old) ? old : dates[0] || "");
        }
      } catch (error) { if (active) setErro(error.message); }
    })();
    return () => { active = false; };
  }, [tabela, foto, ordem]);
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
