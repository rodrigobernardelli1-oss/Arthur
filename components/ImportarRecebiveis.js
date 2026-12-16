"use client";
import { useState } from "react";
import { supabase } from "../lib/supabase";

function parseLine(line) {
  const out = []; let field = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (c === ";" && !quoted) { out.push(field.trim()); field = ""; }
    else field += c;
  }
  if (quoted) throw new Error("Campo CSV com aspas incompletas.");
  out.push(field.trim()); return out;
}
function isoDate(s) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s || "");
  if (!m) throw new Error("Data inválida: " + s);
  const iso = m[3] + "-" + m[2] + "-" + m[1];
  const d = new Date(iso + "T12:00:00Z");
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) throw new Error("Data inválida: " + s);
  return iso;
}
export function parseReceivables(text, name) {
  const stamp = /\((\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\)\.csv$/i.exec(name);
  if (!stamp) throw new Error("O nome precisa conter a data e hora da exportação, como (20261216-112946).csv.");
  const base = stamp[3] + "/" + stamp[2] + "/" + stamp[1];
  isoDate(base);
  const snapshot = base + " " + stamp[4] + ":" + stamp[5] + ":" + stamp[6];
  const rows = []; let due = "";
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (!/documento/i.test(lines[0]) || !/cliente/i.test(lines[0])) throw new Error("Cabeçalho de contas a receber não reconhecido.");
  for (const line of lines.slice(1)) {
    if (!line.trim()) continue;
    const match = /^Vencimento:\s*(\d{2}\/\d{2}\/\d{4})\s*$/i.exec(line.trim());
    if (match) { due = match[1]; isoDate(due); continue; }
    const [documento, emissao, cliente, valor, atraso, conta, ...extra] = parseLine(line);
    if (!due || !documento || !cliente || valor === undefined || conta === undefined || extra.length) throw new Error("Linha incompleta no arquivo.");
    const normalized = valor.replace(/^R\$\s*/, "").replace(/\./g, "").replace(",", ".");
    if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) throw new Error("Valor inválido: " + valor);
    rows.push({ fonte_arquivo: name, data_base_fonte: snapshot, vencimento: due, vencimento_data: isoDate(due),
      documento, emissao, emissao_data: emissao ? isoDate(emissao) : null, cliente,
      valor, valor_numerico: Number(normalized), atraso_dias: atraso || null, conta_bancaria: conta || null });
  }
  if (!rows.length) throw new Error("Nenhum lançamento encontrado.");
  return { name, snapshot, rows };
}
export default function ImportarRecebiveis() {
  const [files, setFiles] = useState([]);
  const [logs, setLogs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  async function select(event) {
    const chosen = [...(event.target.files || [])];
    setFiles([]); setLogs([]); setConfirmed(false);
    const parsed = [], errors = [];
    for (const file of chosen) {
      try {
        if (file.size > 5 * 1024 * 1024) throw new Error("Arquivo acima de 5 MB.");
        const bytes = await file.arrayBuffer(); let text;
        try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
        catch { text = new TextDecoder("windows-1252").decode(bytes); }
        parsed.push(parseReceivables(text, file.name));
      } catch (e) { errors.push(file.name + " · " + e.message); }
    }
    setFiles(parsed); setLogs(errors);
  }
  async function importFiles() {
    if (!confirmed || busy || !files.length) return;
    setBusy(true); const messages = [];
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth?.user) throw new Error("Entre novamente no Arthur.");
      for (const file of files) {
        try {
          const { count, error: readError } = await supabase.from("contas_receber_fotografias")
            .select("id", { count: "exact", head: true }).eq("fonte_arquivo", file.name);
          if (readError) throw readError;
          if (count) { messages.push(file.name + " · já existe (" + count + " linhas), preservado."); continue; }
          const { error } = await supabase.from("contas_receber_fotografias").insert(file.rows);
          if (error) throw error;
          const check = await supabase.from("contas_receber_fotografias").select("id", { count: "exact", head: true }).eq("fonte_arquivo", file.name);
          messages.push(file.name + " · gravado" + (check.error ? "; não foi possível verificar a contagem." : ", " + check.count + " linhas no banco."));
        } catch (e) { messages.push(file.name + " · falha: " + (e.message || "erro de consulta")); }
        setLogs([...messages]);
      }
    } catch (e) { messages.push(e.message); }
    finally { setLogs([...messages]); setBusy(false); setConfirmed(false); }
  }
  return <section className="settings-card" style={{ margin: "16px 0", padding: 16 }}>
    <details>
      <summary>Importar relatórios de contas a receber (CSV)</summary>
      <p>Selecione os CSVs exportados do sistema. Cada arquivo fica como uma fotografia datada, preservando o histórico.</p>
      <input type="file" accept=".csv,text/csv" multiple disabled={busy} onChange={select} />
      {files.map((f, i) => <p key={i}>{f.name} · {f.snapshot} · {f.rows.length} linhas</p>)}
      {files.length > 0 && <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={(e) => setConfirmed(e.target.checked)} /> Confirmo importar estes arquivos para o Supabase.</label>}
      <button type="button" className="primary-button" disabled={!confirmed || busy} onClick={importFiles}>{busy ? "Importando…" : "Importar fotografias"}</button>
      <div role="status">{logs.map((l, i) => <p key={i}>{l}</p>)}</div>
      <p><a href="/financeiro">Atualizar a página para consultar as fotografias</a></p>
    </details>
  </section>;
}
