"use client";
import { useEffect, useState } from "react";
import Shell from "../../../components/Shell";
import { SECTORS, readSyncFile } from "../../../lib/sector-sync";
import { currentUser, getStage, putStage, removeStage, runSavedSync } from "../../../lib/sector-sync-store";

export default function AtualizarBanco() {
  const [stage, setStage] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [receivables, setReceivables] = useState([]);
  const [selection, setSelection] = useState({});
  const [includeCsv, setIncludeCsv] = useState(true);
  const [auto, setAuto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [results, setResults] = useState([]);
  const [manualSector, setManualSector] = useState("financeiro");
  const [manualText, setManualText] = useState("");
  const [manualSource, setManualSource] = useState("");
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const user = await currentUser(); const saved = await getStage(user);
        if (!active || !saved) return;
        setStage(saved); setAuto(Boolean(saved.auto)); setResults(saved.results || []);
      } catch (e) { if (active) setStatus(e.message); }
    })();
    return () => { active = false; };
  }, []);
  async function read(event) {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    setBusy(true); setStatus(""); setResults([]);
    try {
      const parsed = await readSyncFile(file);
      setCandidates(parsed.candidates); setReceivables(parsed.receivables); setIncludeCsv(true);
      const choices = {};
      for (const sector of Object.keys(SECTORS)) {
        const matches = parsed.candidates.map((c, i) => c.sector === sector ? i : -1).filter((i) => i >= 0);
        if (matches.length === 1) choices[sector] = String(matches[0]);
      }
      setSelection(choices); setStatus("Arquivo lido neste dispositivo. Confira as fontes antes de salvar.");
    } catch (e) { setStatus(e.message || "Não consegui ler o arquivo."); }
    finally { setBusy(false); }
  }
  function addManual() {
    if (!manualText.trim()) return;
    if (manualText.length > 200000) { setStatus("Divida o texto em partes de até 200.000 caracteres."); return; }
    const candidate = { sector: manualSector, title: SECTORS[manualSector].label + " · texto manual", source: manualSource.trim(), messages: [{ role: "assistant", text: manualText.trim(), date: "" }] };
    setSelection((old) => ({ ...old, [manualSector]: String(candidates.length) }));
    setCandidates((old) => [...old, candidate]); setManualText(""); setStatus("Texto preparado para revisão.");
  }
  async function sync() {
    setBusy(true); setStatus(""); setResults([]);
    try {
      const user = await currentUser();
      const chosen = Object.keys(SECTORS).filter((k) => selection[k] !== undefined && selection[k] !== "").map((k) => candidates[Number(selection[k])]).filter(Boolean);
      const csv = includeCsv ? receivables : [];
      if (!chosen.length && !csv.length) throw new Error("Selecione pelo menos uma fonte.");
      const saved = { id: crypto.randomUUID(), auto, done: false, candidates: chosen, receivables: csv };
      await putStage(user, saved);
      setStage(saved);
      const output = await runSavedSync(true, setStatus);
      setResults(output || []); setStage(await getStage(user));
      setStatus("Atualização concluída. Os dados históricos existentes foram preservados.");
    } catch (e) { setStatus("Atualização incompleta. A cópia preparada permanece disponível para tentar novamente. " + (e.message || "")); }
    finally { setBusy(false); }
  }
  async function repeat() {
    setBusy(true); setStatus(""); setResults([]);
    try {
      const output = await runSavedSync(true, setStatus);
      const user = await currentUser(); setStage(await getStage(user)); setResults(output || []);
      setStatus("Verificação concluída.");
    } catch (e) { setStatus("Não foi possível concluir. " + (e.message || "")); }
    finally { setBusy(false); }
  }
  async function toggleAuto(value) {
    setAuto(value);
    if (!stage) return;
    try {
      const user = await currentUser(); const saved = { ...stage, auto: value };
      await putStage(user, saved); setStage(saved);
    } catch (e) { setAuto(!value); setStatus(e.message); }
  }
  async function clearLocal() {
    try {
      await removeStage(await currentUser()); setStage(null); setAuto(false);
      setStatus("Cópia local removida. O conteúdo do Supabase foi preservado.");
    } catch (e) { setStatus(e.message); }
  }
  return <Shell titulo="Atualizar banco de dados" sub="Importe novidades dos setores e relatórios financeiros com preservação do histórico.">
    <div className="settings-section">
      <a className="subtle-button" href="/configuracoes">Voltar às configurações</a>
      <div className="settings-card">
        <h3>Fontes do ChatGPT e relatórios</h3>
        <p>Selecione o ZIP de recuperação do Arthur, a exportação de conversas do ChatGPT ou um CSV financeiro datado. Somente os três setores reconhecidos e os CSVs financeiros serão preparados.</p>
        <input type="file" accept=".zip,.json,.csv" disabled={busy} onChange={read} />
        <p className="field-hint">O link de um chat privado não permite ao Arthur acompanhar suas mensagens sozinho. Para obter novidades do ChatGPT, forneça uma exportação atualizada ou cole o texto.</p>
        {Object.entries(SECTORS).map(([key, sector]) => {
          const matches = candidates.map((c, i) => ({ ...c, index: i })).filter((c) => c.sector === key);
          if (!matches.length) return null;
          return <label key={key}>{sector.label}
            <select value={selection[key] ?? ""} disabled={busy} onChange={(e) => setSelection((old) => ({ ...old, [key]: e.target.value }))}>
              <option value="">Não importar</option>
              {matches.map((c) => <option key={c.index} value={c.index}>{c.title} · {c.messages.length} mensagens · {c.source || "manual"}</option>)}
            </select>
          </label>;
        })}
        {receivables.length > 0 && <label><input type="checkbox" checked={includeCsv} onChange={(e) => setIncludeCsv(e.target.checked)} disabled={busy} /> Importar {receivables.length} fotografias financeiras datadas</label>}
        <label><input type="checkbox" checked={auto} onChange={(e) => void toggleAuto(e.target.checked)} disabled={busy} /> Repetir automaticamente uma atualização pendente ao abrir o Arthur neste dispositivo</label>
        <p className="field-hint">Salvar fontes mantém uma cópia dos setores selecionados neste dispositivo para novas tentativas. Registros idênticos são ignorados.</p>
        <button className="primary-button" type="button" disabled={busy || (!candidates.length && !receivables.length)} onClick={sync}>{busy ? "Atualizando…" : "Salvar fontes e atualizar banco"}</button>
      </div>
      <div className="settings-card">
        <h3>Adicionar atualização manual</h3>
        <label>Setor<select value={manualSector} onChange={(e) => setManualSector(e.target.value)}>{Object.entries(SECTORS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</select></label>
        <label>Link do chat, opcional<input type="url" value={manualSource} onChange={(e) => setManualSource(e.target.value)} placeholder="https://chatgpt.com/c/..." /></label>
        <textarea rows={6} value={manualText} onChange={(e) => setManualText(e.target.value)} placeholder="Cole a atualização deste setor" />
        <button type="button" disabled={!manualText.trim() || busy} onClick={addManual}>Preparar texto</button>
      </div>
      {stage && <div className="settings-card">
        <h3>Últimas fontes preparadas neste dispositivo</h3>
        <p>{stage.done ? "Atualização concluída" : "Atualização pendente"} · {stage.candidates?.length || 0} chats · {stage.receivables?.length || 0} relatórios</p>
        <button type="button" disabled={busy} onClick={repeat}>Atualizar novamente</button>
        <button type="button" disabled={busy} onClick={clearLocal}>Remover cópia local</button>
      </div>}
      <div role="status">{status && <p>{status}</p>}{results.map((r, i) => <p key={i}>{r}</p>)}</div>
    </div>
  </Shell>;
}
