"use client";

import { useEffect, useState } from "react";
import { checkUpdates, pendingOperation } from "../../../lib/chatgpt-sync";
import Shell from "../../../components/Shell";
import { supabase } from "../../../lib/supabase";
import { CHATGPT_SECTORS } from "../../../lib/chatgpt-import";

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
async function hash(value) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}
function uuid(value) {
  const h = value.slice(0, 32).split("");
  h[12] = "4";
  h[16] = "8";
  const s = h.join("");
  return [s.slice(0, 8), s.slice(8, 12), s.slice(12, 16), s.slice(16, 20), s.slice(20)].join("-");
}
function validSource(value) {
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || !["chatgpt.com", "chat.openai.com"].includes(u.hostname) || u.port || u.username || u.password) return "";
    if (!/^\/(?:c|g\/[^/]+\/c)\/[a-zA-Z0-9-]+\/?$/.test(u.pathname)) return "";
    return "https://chatgpt.com" + u.pathname.replace(/\/$/, "");
  } catch { return ""; }
}
function parseExport(raw) {
  const source = validSource(raw?.source);
  if (!source || !Array.isArray(raw?.messages) || !raw.messages.length || raw.messages.length > 20000) {
    throw new Error("O arquivo precisa conter a origem e uma lista válida de mensagens.");
  }
  const messages = raw.messages.map((m) => {
    if (!["user", "assistant"].includes(m?.role) || typeof m.text !== "string" || m.text.length > 200000) {
      throw new Error("Há uma mensagem inválida no arquivo.");
    }
    const files = Array.isArray(m.files) ? m.files.filter((f) => typeof f === "string").slice(0, 50).map((f) => f.slice(0, 300)) : [];
    return { role: m.role, text: m.text, files };
  }).filter((m) => m.text.trim() || m.files.length);
  if (!messages.length) throw new Error("Nenhuma mensagem válida foi encontrada.");
  return { source, messages, capturedAt: typeof raw.captured_at === "string" ? raw.captured_at.slice(0, 40) : "" };
}

// Only the selected conversation is sent to Supabase. The export stays in the browser.
function exportMessages(conversation, source) {
  const mapping = conversation.mapping || {};
  let node = conversation.current_node;
  const chain = [];
  const visited = new Set();
  while (node && mapping[node] && !visited.has(node)) {
    visited.add(node);
    chain.push(mapping[node]);
    node = mapping[node].parent;
  }
  if (!chain.length) throw new Error("Não foi possível identificar a sequência deste chat.");
  const messages = chain.reverse().flatMap(({ message }) => {
    const role = message?.author?.role;
    if (!["user", "assistant"].includes(role)) return [];
    if (message?.channel && message.channel !== "final") return [];
    const parts = message?.content?.parts;
    const text = Array.isArray(parts) ? parts.filter((v) => typeof v === "string").join("\n") : String(message?.content?.text || "");
    return text.trim() ? [{ role, text, files: [] }] : [];
  });
  return parseExport({ source, messages, captured_at: new Date().toISOString() });
}

export default function ImportarHistorico() {
  const [sector, setSector] = useState("financeiro");
  const [data, setData] = useState(null);
  const [exports, setExports] = useState([]);
  const [selected, setSelected] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [fileName, setFileName] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [comparison, setComparison] = useState(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState("");

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("pendente");
    if (!id) return;
    let active = true;
    (async () => {
      try {
        const { data: auth } = await supabase.auth.getUser();
        const item = await pendingOperation("get", id);
        if (!active) return;
        if (!item || !auth?.user || item.user !== auth.user.id) {
          setError("Atualização não disponível neste dispositivo ou nesta conta."); return;
        }
        setSector(item.sector); setData(item.data); setFileName("Atualização preparada");
      } catch { if (active) setError("Não foi possível abrir a atualização preparada."); }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setComparison(null); setCheckError("");
    if (!data) { setChecking(false); return; }
    let active = true;
    setChecking(true);
    (async () => {
      try {
        const result = await checkUpdates(supabase, data);
        if (!active) return;
        if (result.exists && result.count > 0) {
          await pendingOperation("put", result.id, { user: result.user, data, sector });
          if (!active) return;
          window.localStorage.setItem("arthur-sync-pending:" + result.id, String(result.count));
        }
        if (active) setComparison(result);
      } catch (e) { if (active) setCheckError(e.message || "Não foi possível comparar o histórico."); }
      finally { if (active) setChecking(false); }
    })();
    return () => { active = false; };
  }, [data, sector]);

  async function readFile(event) {
    const file = event.target.files?.[0];
    setData(null); setExports([]); setSelected(""); setSourceUrl(""); setReviewed(false); setError(""); setProgress(""); setFileName("");
    if (!file) return;
    try {
      if (!/\.json$/i.test(file.name) || file.size > 200000000) throw new Error("Selecione um JSON de até 200 MB.");
      const raw = JSON.parse(await file.text());
      if (Array.isArray(raw)) {
        const chats = raw.filter((item) => item?.mapping && (item.id || item.conversation_id));
        if (!chats.length) throw new Error("Nenhuma conversa encontrada na exportação.");
        setExports(chats); setFileName(file.name);
      } else { setData(parseExport(raw)); setFileName(file.name); }
    } catch (e) { setError(e.message || "Não consegui ler o arquivo."); }
  }

  function prepareSelected() {
    setError(""); setData(null); setReviewed(false);
    const chat = exports[Number(selected)];
    const source = validSource(sourceUrl.trim());
    if (selected === "" || !chat || !source) { setError("Selecione o chat e cole o link original dele."); return; }
    if (source.split("/").pop() !== String(chat.id || chat.conversation_id)) {
      setError("O link precisa pertencer à conversa selecionada."); return;
    }
    try { setData(exportMessages(chat, source)); }
    catch (err) { setError(err.message); }
  }

  async function save() {
    if (!data || !reviewed || busy) return;
    setBusy(true); setError(""); setProgress("Verificando a sessão…");
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth?.user) throw new Error("Entre novamente no Arthur.");
      const userId = auth.user.id;
      const id = uuid(await hash("chatgpt-conversation-v1|" + userId + "|" + data.source));
      const folder = CHATGPT_SECTORS[sector].folder;
      const { error: chatError } = await supabase.from("arthur_conversas").upsert({
        id, usuario_id: userId, titulo: folder + " · Histórico ChatGPT", pasta: folder
      }, { onConflict: "id", ignoreDuplicates: true });
      if (chatError) throw new Error(chatError.message);
      const occurrences = new Map();
      let batch = [], bytes = 0, saved = 0;
      async function flush() {
        if (!batch.length) return;
        const { error: messageError } = await supabase.from("arthur_mensagens").upsert(batch, {
          onConflict: "request_id,papel", ignoreDuplicates: true
        });
        if (messageError) throw new Error(messageError.message);
        saved += batch.length; batch = []; bytes = 0;
        setProgress("Processadas " + saved.toLocaleString("pt-BR") + " de " + data.messages.length.toLocaleString("pt-BR") + " mensagens…");
      }
      for (let i = 0; i < data.messages.length; i++) {
        const m = data.messages[i];
        const fingerprint = await hash(JSON.stringify([m.role, m.text, m.files]));
        const occurrence = occurrences.get(fingerprint) || 0;
        occurrences.set(fingerprint, occurrence + 1);
        const requestId = "chatgpt:" + await hash([userId, data.source, fingerprint, occurrence].join("|"));
        const row = {
          conversa_id: id, usuario_id: userId, request_id: requestId, papel: m.role,
          conteudo: m.text || "Anexo citado no histórico",
          anexo: { filename: m.files.join(", ") || null, arquivos_citados: m.files, origem: "ChatGPT", sourceUrl: data.source, capturedAt: data.capturedAt, ordem_importada: i, data_sintetica: true },
          criado_em: new Date(Date.UTC(2000, 0, 1) + i * 1000).toISOString()
        };
        const size = JSON.stringify(row).length;
        if (batch.length && (batch.length >= 80 || bytes + size > 180000)) await flush();
        batch.push(row); bytes += size;
      }
      await flush();
      await pendingOperation("delete", id).catch(() => {});
      window.localStorage.removeItem("arthur-sync-pending:" + id);
      setComparison({ id, user: userId, exists: true, count: 0 });
      setProgress("Histórico atualizado. Abra Agente Arthur e selecione a pasta " + folder + ".");
      setReviewed(false);
    } catch (e) {
      setError("A importação pode ter sido parcial. Repetir o mesmo arquivo preserva os registros já importados. " + (e.message || ""));
    } finally { setBusy(false); }
  }

  return <Shell titulo="Importar histórico dos chats" sub="Crie uma conversa por setor com as mensagens disponíveis no arquivo.">
    <div className="settings-section">
      <a className="subtle-button" href="/configuracoes">Voltar às configurações</a>
      <div className="settings-card">
        <label>Setor
          <select value={sector} disabled={busy} onChange={(e) => { setSector(e.target.value); setReviewed(false); setProgress(""); }}>
            {Object.entries(CHATGPT_SECTORS).map(([key, s]) => <option key={key} value={key}>{s.folder}</option>)}
          </select>
        </label>
        <label className="upload-button">Selecionar histórico JSON
          <input type="file" accept=".json,application/json" disabled={busy} onChange={readFile} />
        </label>
        {exports.length > 0 && <div>
          <p>Exportação lida neste dispositivo. Escolha apenas o chat do setor desejado. Reimportações idênticas são deduplicadas. Versões com formatação diferente podem gerar duplicatas.</p>
          <label>Conversa da exportação
            <select value={selected} onChange={(e) => { setSelected(e.target.value); setData(null); setReviewed(false); }}>
              <option value="">Selecione</option>
              {exports.map((chat, index) => <option key={index} value={String(index)}>{chat.title || "Sem título"} · {chat.id || chat.conversation_id}</option>)}
            </select>
          </label>
          <label>Link original do chat no ChatGPT
            <input type="url" value={sourceUrl} onChange={(e) => { setSourceUrl(e.target.value); setData(null); setReviewed(false); }} placeholder="https://chatgpt.com/..." />
          </label>
          <button type="button" onClick={prepareSelected} disabled={busy}>Preparar conversa selecionada</button>
        </div>}
        {data && <p>{fileName} · {data.messages.length.toLocaleString("pt-BR")} mensagens</p>}
        <p className="field-hint">As datas originais não disponíveis são substituídas por uma ordem de importação. Nomes de anexos são referências. A base de conhecimento permanece separada.</p>
        <label><input type="checkbox" checked={reviewed} disabled={busy || !data} onChange={(e) => setReviewed(e.target.checked)} /> Confirmei o setor e o conteúdo.</label>
        {checking && <p role="status">Comparando com o histórico salvo…</p>}
        {checkError && <p className="inline-error" role="alert">{checkError}</p>}
        {comparison?.exists && <p role="status">{comparison.count ? comparison.count + " mensagens novas encontradas." : "Nenhuma mensagem nova neste arquivo."}</p>}
        {(!comparison?.exists || comparison.count > 0) && <button type="button" className="primary-button" disabled={!data || !reviewed || busy || checking || !comparison} onClick={save}>{busy ? "Importando…" : comparison?.exists ? "Sincronizar " + comparison.count + " mensagens novas" : "Salvar conversa"}</button>}
        <p className="field-hint">Para verificar novidades no ChatGPT, selecione uma exportação atualizada. O link sozinho não permite consultar a conversa privada.</p>
        {progress && <p role="status">{progress}</p>}
        {error && <p className="inline-error" role="alert">{error}</p>}
      </div>
    </div>
  </Shell>;
}
