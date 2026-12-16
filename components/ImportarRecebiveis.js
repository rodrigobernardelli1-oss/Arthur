"use client";
import { useState } from "react";
import { supabase } from "../lib/supabase";

import { parseReceivables } from "../lib/receivables-csv";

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
