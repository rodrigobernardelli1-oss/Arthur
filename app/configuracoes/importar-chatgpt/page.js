"use client";

import { useRef, useState } from "react";
import Shell from "../../../components/Shell";
import { supabase } from "../../../lib/supabase";
import { CHATGPT_SECTORS, CHATGPT_IMPORT_LIMIT, exportPrompt } from "../../../lib/chatgpt-import";

export default function ImportarChatGPT() {
  const [sector, setSector] = useState("financeiro");
  const [sourceUrl, setSourceUrl] = useState("");
  const [content, setContent] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const promptRef = useRef(null);

  function clearNotice() { setMessage(""); setError(""); setReviewed(false); }

  async function copyPrompt() {
    setError(""); setMessage("");
    try {
      await navigator.clipboard.writeText(exportPrompt(sector));
      setMessage("Pedido copiado. Cole no chat escolhido no ChatGPT.");
    } catch {
      promptRef.current?.focus();
      promptRef.current?.select();
      setError("Selecionei o pedido. Use a opção de copiar do seu dispositivo.");
    }
  }

  async function readFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    clearNotice();
    if (!/\.(txt|md)$/i.test(file.name) || file.size > 2100000) {
      setError("Escolha um arquivo TXT ou Markdown de até 2,1 MB com apenas esta conversa.");
      return;
    }
    try {
      const value = await file.text();
      if (value.length > CHATGPT_IMPORT_LIMIT) { setError("O arquivo excede 500.000 caracteres. Divida em partes e importe cada uma."); return; }
      setContent(value);
      setMessage(`Arquivo ${file.name} carregado para revisão.`);
    } catch { setError("Não consegui ler o arquivo."); }
  }

  async function save(event) {
    event.preventDefault();
    setError(""); setMessage("");
    if (!reviewed || !content.trim() || content.length > CHATGPT_IMPORT_LIMIT) return;
    setBusy(true);
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !data?.session?.access_token) throw new Error("Entre novamente no Arthur para importar.");
      const response = await fetch("/api/chatgpt-import", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ sector, sourceUrl, content, reviewed })
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) throw new Error(result?.error || "Não foi possível concluir a importação.");
      setMessage(`Importação concluída. ${result.inserted} parte(s) salva(s) e ${result.duplicates} duplicata(s) ignorada(s).`);
      setContent(""); setReviewed(false);
    } catch (err) { setError(err.message || "Falha ao importar."); }
    finally { setBusy(false); }
  }

  return <Shell titulo="Importar conversas do ChatGPT" sub="Guarde informações dos três chats escolhidos na base de conhecimento do Arthur.">
    <div className="settings-section">
      <a className="subtle-button" href="/configuracoes">Voltar às configurações</a>
      <a className="subtle-button" href="/configuracoes/importar-historico">Importar histórico para os chats</a>
      <div className="settings-card">
        <h3>1. Escolha o setor</h3>
        <label>Chat de origem
          <select value={sector} disabled={busy} onChange={event => { setSector(event.target.value); setSourceUrl(""); clearNotice(); }}>
            {Object.entries(CHATGPT_SECTORS).map(([key, item]) => <option key={key} value={key}>{item.folder}</option>)}
          </select>
        </label>
        <p className="field-hint">Abra o chat fixado correspondente no ChatGPT e envie o pedido abaixo. Se a resposta vier em partes, importe cada parte.</p>
        <textarea ref={promptRef} readOnly value={exportPrompt(sector)} rows={7} aria-label="Pedido para exportar a conversa" />
        <button className="subtle-button" type="button" onClick={copyPrompt}>Copiar pedido para o ChatGPT</button>
      </div>
      <form className="settings-card" onSubmit={save}>
        <h3>2. Revise e salve</h3>
        <label>Link do chat de origem, se quiser registrar
          <input type="url" value={sourceUrl} disabled={busy} onChange={event => { setSourceUrl(event.target.value); clearNotice(); }} placeholder="https://chatgpt.com/c/..." />
        </label>
        <label className="upload-button">Selecionar TXT ou Markdown<input type="file" accept=".txt,.md,text/plain,text/markdown" disabled={busy} onChange={readFile} /></label>
        <label className="content-label">Conteúdo da resposta do ChatGPT
          <textarea value={content} disabled={busy} onChange={event => { setContent(event.target.value); clearNotice(); }} rows={12} placeholder="Cole aqui o conteúdo do chat escolhido." />
        </label>
        <p className="field-hint">{content.length.toLocaleString("pt-BR")} / {CHATGPT_IMPORT_LIMIT.toLocaleString("pt-BR")} caracteres. Não envie a exportação completa da conta.</p>
        {content.length > CHATGPT_IMPORT_LIMIT ? <p className="inline-error">Divida o conteúdo em partes antes de salvar.</p> : null}
        <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <input type="checkbox" checked={reviewed} disabled={busy} onChange={event => setReviewed(event.target.checked)} />
          Revisei o conteúdo e ele pertence ao chat deste setor.
        </label>
        <button className="primary-button" type="submit" disabled={busy || !reviewed || !content.trim() || content.length > CHATGPT_IMPORT_LIMIT}>{busy ? "Salvando…" : "Salvar na base de conhecimento"}</button>
      </form>
      {message ? <p role="status">{message}</p> : null}
      {error ? <p className="inline-error" role="alert">{error}</p> : null}
      <p className="field-hint">Os registros ficam disponíveis na base compartilhada do Arthur. A importação preserva versões anteriores e ignora uma cópia idêntica. Documentos e imagens originais precisam ser anexados separadamente na base adequada.</p>
    </div>
  </Shell>;
}
