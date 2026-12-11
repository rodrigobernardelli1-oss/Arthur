"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Shell from "../../components/Shell";
import { supabase } from "../../lib/supabase";

const INITIAL = { role: "assistant", content: "Olá! Sou o Agente Arthur. Pergunte sobre os dados disponíveis do sistema ou anexe uma imagem/PDF para eu analisar." };
const newId = () => window.crypto?.randomUUID?.() || "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); });

function instantReply(message, hasFile) {
  if (hasFile) return null;
  const normalized = message.trim().toLocaleLowerCase("pt-BR").replace(/[!?,.\s🙂😊👋]+$/u, "");
  if (/^(oi+|oie+|olá+|ola+|bom dia|boa tarde|boa noite|e aí|eai|iai|iaí|iae|opa|salve|tudo bem|tudo bom)([,!\s]+(tudo( bem| bom| certo)?|como vai))?$/.test(normalized)) {
    return "Oi, Rodrigo! Tudo certo? 😊 O que você precisa resolver hoje? Posso consultar os dados disponíveis ou analisar uma imagem/PDF que você enviar.";
  }
  if (/^(obrigado|obrigada|valeu|obg)$/.test(normalized)) return "Por nada, Rodrigo! Se precisar, é só me chamar.";
  return null;
}

function streamMessage(value) {
  if (!value) return null;
  const line = value.split("\n").find((item) => item.startsWith("data:"));
  if (!line) return null;
  try { return JSON.parse(line.slice(5).trim()); } catch { return null; }
}

export default function Agente() {
  const [messages, setMessages] = useState([INITIAL]);
  const [conversations, setConversations] = useState([]);
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [switching, setSwitching] = useState(true);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [historyWarning, setHistoryWarning] = useState("");
  const [conversationId, setConversationId] = useState("");
  const scrollRef = useRef(null);
  const fileRef = useRef(null);

  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages, busy, progress]);

  const loadConversationMessages = useCallback(async (id) => {
    const { data, error: loadError } = await supabase.from("arthur_mensagens")
      .select("papel,conteudo,anexo,criado_em").eq("conversa_id", id).order("criado_em", { ascending: true }).limit(500);
    if (loadError) throw loadError;
    setMessages(data?.length ? data.map((row) => ({ role: row.papel, content: row.conteudo, fileName: row.anexo?.filename || null })) : [INITIAL]);
  }, []);

  const refreshConversations = useCallback(async (preferredId) => {
    const { data, error: listError } = await supabase.from("arthur_conversas")
      .select("id,titulo,criado_em,atualizado_em").order("atualizado_em", { ascending: false }).limit(100);
    if (listError) throw listError;
    const list = data || [];
    setConversations(list);
    let selectedId = preferredId || window.localStorage.getItem("arthur-conversa-id");
    if (!list.some((item) => item.id === selectedId)) selectedId = list[0]?.id || "";
    if (!selectedId) {
      selectedId = newId();
      const { error: createError } = await supabase.from("arthur_conversas").insert({ id: selectedId, titulo: "Nova conversa" });
      if (createError) throw createError;
      const created = { id: selectedId, titulo: "Nova conversa", criado_em: new Date().toISOString(), atualizado_em: new Date().toISOString() };
      setConversations((old) => [created, ...old]);
    }
    setConversationId(selectedId);
    window.localStorage.setItem("arthur-conversa-id", selectedId);
    await loadConversationMessages(selectedId);
  }, [loadConversationMessages]);

  useEffect(() => {
    let active = true;
    (async () => {
      try { await refreshConversations(); }
      catch (e) {
        if (!active) return;
        const fallbackId = window.localStorage.getItem("arthur-conversa-id") || newId();
        window.localStorage.setItem("arthur-conversa-id", fallbackId);
        setConversationId(fallbackId);
        setHistoryWarning("Para salvar e alternar entre vários chats, execute a migração atual do Arthur no SQL Editor do Supabase.");
      } finally { if (active) setSwitching(false); }
    })();
    return () => { active = false; };
  }, [refreshConversations]);

  async function createConversation() {
    if (busy || switching) return;
    setError(""); setHistoryWarning("");
    const id = newId();
    const createdAt = new Date().toISOString();
    const { error: createError } = await supabase.from("arthur_conversas").insert({ id, titulo: "Nova conversa" });
    if (createError) {
      setHistoryWarning("Não foi possível criar o chat no Supabase. Execute a migração atual do Arthur e tente novamente.");
      return;
    }
    setConversations((old) => [{ id, titulo: "Nova conversa", criado_em: createdAt, atualizado_em: createdAt }, ...old]);
    setConversationId(id); window.localStorage.setItem("arthur-conversa-id", id);
    setMessages([INITIAL]); setText(""); setFile(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function openConversation(id) {
    if (id === conversationId || busy || switching) return;
    setSwitching(true); setError(""); setHistoryWarning("");
    try {
      await loadConversationMessages(id);
      setConversationId(id); window.localStorage.setItem("arthur-conversa-id", id);
      setText(""); setFile(null); if (fileRef.current) fileRef.current.value = "";
    } catch (e) { setError(`Não consegui abrir esse chat: ${e.message}`); }
    finally { setSwitching(false); }
  }

  async function selectFile(event) {
    const selected = event.target.files?.[0];
    setError("");
    if (!selected) return;
    if (!["image/png", "image/jpeg", "image/webp", "application/pdf"].includes(selected.type)) {
      setError("Anexe uma imagem PNG/JPEG/WebP ou um PDF."); event.target.value = ""; return;
    }
    if (selected.size > 3 * 1024 * 1024) {
      setError("O arquivo deve ter até 3 MB."); event.target.value = ""; return;
    }
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(selected);
      });
      setFile({ name: selected.name, mimeType: selected.type, data: String(dataUrl).split(",")[1] });
    } catch { setError("Não consegui ler esse arquivo."); }
  }

  async function saveQuickTurn(userMessage, assistantMessage) {
    if (!conversationId) return;
    const current = conversations.find((item) => item.id === conversationId);
    const title = !current || current.titulo === "Nova conversa" ? userMessage.content.slice(0, 72) : current.titulo;
    const requestId = newId();
    const now = new Date().toISOString();
    const [conv, saved] = await Promise.all([
      supabase.from("arthur_conversas").upsert({ id: conversationId, titulo: title, atualizado_em: now }, { onConflict: "id" }),
      supabase.from("arthur_mensagens").upsert([
        { conversa_id: conversationId, request_id: requestId, papel: "user", conteudo: userMessage.content },
        { conversa_id: conversationId, request_id: requestId, papel: "assistant", conteudo: assistantMessage.content }
      ], { onConflict: "request_id,papel", ignoreDuplicates: true })
    ]);
    if (conv.error || saved.error) setHistoryWarning("A resposta rápida apareceu, mas não foi possível salvá-la. Confira a migração do Supabase.");
    else setConversations((old) => old.map((item) => item.id === conversationId ? { ...item, titulo: title, atualizado_em: now } : item).sort((a, b) => b.atualizado_em.localeCompare(a.atualizado_em)));
  }

  async function readAgentStream(response) {
    if (!response.ok) {
      const raw = await response.text();
      try { throw new Error(JSON.parse(raw).error || `Servidor HTTP ${response.status}.`); }
      catch (e) { if (e instanceof SyntaxError) throw new Error(`Servidor HTTP ${response.status}.`); throw e; }
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error("O servidor não iniciou o fluxo de resposta.");
    const decoder = new TextDecoder();
    let buffer = ""; let result = null;
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      const frames = buffer.split("\n\n"); buffer = frames.pop() || "";
      for (const frame of frames) {
        const event = streamMessage(frame);
        if (!event) continue;
        if (event.type === "progress") setProgress(event.message || "Trabalhando…");
        if (event.type === "done") result = event;
      }
      if (done) break;
    }
    const finalEvent = result || streamMessage(buffer);
    if (!finalEvent || finalEvent.type !== "done") throw new Error("A conexão terminou antes de o Arthur concluir a resposta.");
    if (!finalEvent.ok || finalEvent.payload?.error) throw new Error(finalEvent.payload?.error || "Não consegui concluir agora.");
    return finalEvent.payload;
  }

  async function send() {
    const prompt = text.trim() || (file ? "Analise o arquivo anexado e resuma as informações importantes." : "");
    if (!prompt || busy || switching) return;
    const userMessage = { role: "user", content: prompt, fileName: file?.name || null };
    const quickReply = instantReply(prompt, Boolean(file));
    if (quickReply) {
      const assistantMessage = { role: "assistant", content: quickReply };
      setMessages((old) => [...old, userMessage, assistantMessage]); setText("");
      await saveQuickTurn(userMessage, assistantMessage);
      return;
    }
    setBusy(true); setProgress(file ? "Preparando o arquivo para análise…" : "Entendendo sua solicitação…"); setError("");
    const previous = messages.slice(-8).map((m) => ({ role: m.role === "assistant" ? "model" : "user", content: m.fileName ? `${m.content} [arquivo anexado: ${m.fileName}]` : m.content }));
    setMessages((old) => [...old, userMessage]); setText("");
    const upload = file; setFile(null); if (fileRef.current) fileRef.current.value = "";
    const requestId = newId();
    let conversationTitle = "";
    try {
      const current = conversations.find((item) => item.id === conversationId);
      conversationTitle = !current || current.titulo === "Nova conversa" ? prompt.slice(0, 72) : current.titulo;
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (sessionError || !token) throw new Error("Sua sessão expirou. Entre novamente no Arthur.");
      const savedUserTurn = await supabase.from("arthur_mensagens").upsert({
        conversa_id: conversationId, request_id: requestId, papel: "user", conteudo: prompt,
        anexo: upload ? { filename: upload.name, mimeType: upload.mimeType } : null
      }, { onConflict: "request_id,papel", ignoreDuplicates: true });
      const savedConversation = await supabase.from("arthur_conversas").upsert({
        id: conversationId, titulo: conversationTitle, atualizado_em: new Date().toISOString()
      }, { onConflict: "id" });
      if (savedUserTurn.error || savedConversation.error) {
        setHistoryWarning("Sua mensagem está sendo consultada, mas ainda não consegui salvá-la no histórico. Confira a migração do Supabase.");
      } else {
        setConversations((old) => old.map((item) => item.id === conversationId ? { ...item, titulo: conversationTitle, atualizado_em: new Date().toISOString() } : item));
      }
      const response = await fetch("/api/agente", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ requestId, conversationId, conversationTitle, message: prompt, history: previous, attachment: upload ? { filename: upload.name, mimeType: upload.mimeType, data: upload.data } : null })
      });
      const result = await readAgentStream(response);
      setMessages((old) => [...old, { role: "assistant", content: result.answer || "Não recebi uma resposta." }]);
      if (result.historySaved === false) setHistoryWarning("A resposta chegou, mas o histórico não foi salvo. Confira se a migração do Supabase foi executada.");
      setConversations((old) => old.map((item) => item.id === conversationId ? { ...item, titulo: conversationTitle, atualizado_em: new Date().toISOString() } : item).sort((a, b) => b.atualizado_em.localeCompare(a.atualizado_em)));
    } catch (e) {
      const failureMessage = `Não consegui concluir: ${e.message}`;
      setMessages((old) => [...old, { role: "assistant", content: failureMessage }]);
      if (conversationId && requestId) {
        const saved = await supabase.from("arthur_mensagens").upsert({ conversa_id: conversationId, request_id: requestId, papel: "assistant", conteudo: failureMessage }, { onConflict: "request_id,papel", ignoreDuplicates: true });
        if (saved.error) setHistoryWarning("A resposta de erro não foi salva. Confira a migração do Supabase.");
      }
    } finally { setBusy(false); setProgress(""); }
  }

  return (
    <Shell titulo="Agente Arthur" sub="Converse sobre os dados da Mega Sul, mantenha vários chats e envie imagens ou PDFs para análise.">
      <div className="agent-layout">
        <aside className="chat-sidebar">
          <button type="button" className="new-chat" onClick={createConversation} disabled={busy || switching}>＋ Nova conversa</button>
          <div className="chat-list-label">Seus chats</div>
          <div className="chat-list">
            {conversations.map((item) => <button key={item.id} type="button" title={item.titulo} onClick={() => openConversation(item.id)} className={`chat-item ${item.id === conversationId ? "active" : ""}`} disabled={busy || switching}>{item.titulo || "Nova conversa"}</button>)}
            {!conversations.length && <div className="empty-chats">Os chats salvos aparecerão aqui.</div>}
          </div>
        </aside>
        <section className="chat-panel">
          {historyWarning && <div className="history-warning">{historyWarning}</div>}
          <div ref={scrollRef} aria-live="polite" className="message-list">
            {messages.map((message, index) => <div key={`${conversationId}-${index}`} className={`bubble ${message.role === "user" ? "user-bubble" : "assistant-bubble"}`}>
              {message.content}{message.fileName && <div className="file-name">📎 {message.fileName}</div>}
            </div>)}
            {(busy || switching) && <div className="working" aria-live="polite"><span className="spinner" />{switching ? "Abrindo conversa…" : progress || "Arthur está trabalhando…"}</div>}
          </div>
          <div className="composer">
            {file && <div className="attached-file">📎 {file.name}<button type="button" onClick={() => { setFile(null); if (fileRef.current) fileRef.current.value = ""; }}>Remover</button></div>}
            <textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} placeholder="Ex.: Quais contas a receber da Grendene aparecem na última fotografia?" rows={3} maxLength={5000} disabled={busy || switching} />
            {error && <div role="alert" className="error-text">{error}</div>}
            <div className="composer-actions">
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={selectFile} disabled={busy || switching} />
              <button type="button" className="send-button" onClick={send} disabled={busy || switching || (!text.trim() && !file)}>Enviar</button>
            </div>
            <div className="footer-note">O Arthur mostra as etapas da consulta. A duração depende do provedor de IA e do limite do Vercel. Imagens e PDFs até 3 MB.</div>
          </div>
        </section>
      </div>
      <style jsx>{`
        .agent-layout{height:calc(100vh - 150px);min-height:480px;display:grid;grid-template-columns:230px minmax(0,1fr);gap:12px;color:#e6edf3}
        .chat-sidebar,.chat-panel{min-height:0;border:1px solid #243247;border-radius:10px;background:#111a27;overflow:hidden}
        .chat-sidebar{display:flex;flex-direction:column;padding:10px}
        .new-chat{width:100%;text-align:left;background:#1b2a3d;color:#e6edf3;border:1px solid #33445c;border-radius:8px;padding:10px;cursor:pointer;font:inherit}
        .new-chat:hover,.chat-item:hover{background:#203249}
        .chat-list-label{margin:16px 8px 7px;color:#8ea2bb;font-size:12px;text-transform:uppercase;letter-spacing:.04em}
        .chat-list{overflow-y:auto;display:flex;flex-direction:column;gap:4px}
        .chat-item{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;border:0;border-radius:7px;background:transparent;color:#c9d4e2;padding:9px;cursor:pointer;font:inherit;font-size:13px}
        .chat-item.active{background:#25364b;color:#fff}
        .chat-item:disabled,.new-chat:disabled{opacity:.6;cursor:wait}
        .empty-chats{padding:8px;color:#8295ab;font-size:12px}
        .chat-panel{display:flex;flex-direction:column}
        .history-warning{padding:9px 12px;background:#382f18;color:#f3d98d;border-bottom:1px solid #544725;font-size:12px}
        .message-list{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:12px}
        .bubble{max-width:88%;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5;padding:10px 13px;border-radius:12px;border:1px solid #2a3b52}
        .assistant-bubble{align-self:flex-start;background:#182536}
        .user-bubble{align-self:flex-end;background:#1b3a35}
        .file-name{color:#a8c7d7;font-size:12px;margin-top:6px}
        .working{display:flex;align-items:center;gap:9px;color:#b3c5d8;padding:8px;font-size:13px}
        .spinner{width:15px;height:15px;border:2px solid #41536a;border-top-color:#75b7ff;border-radius:50%;animation:spin .8s linear infinite;flex:none}
        @keyframes spin{to{transform:rotate(360deg)}}
        .composer{border-top:1px solid #243247;padding:12px}
        textarea{width:100%;resize:vertical;background:#0f1722;color:#e6edf3;border:1px solid #33445c;border-radius:8px;padding:11px;font:inherit}
        textarea:disabled{opacity:.7}
        .composer-actions{display:flex;gap:10px;align-items:center;margin-top:9px}
        .composer-actions input{max-width:70%}
        .send-button{margin-left:auto;background:#2f6fed;color:#fff;border:0;border-radius:7px;padding:9px 16px;cursor:pointer}
        .send-button:disabled{opacity:.55;cursor:wait}
        .attached-file{font-size:13px;color:#b8d8d1;margin-bottom:8px}
        .attached-file button{margin-left:8px}
        .footer-note{color:#8295ab;font-size:12px;margin-top:7px}
        .error-text{color:#ff9b9b;margin-top:7px;font-size:13px}
        @media(max-width:760px){.agent-layout{grid-template-columns:1fr;grid-template-rows:130px minmax(340px,1fr);height:calc(100vh - 135px)}.chat-sidebar{padding:8px}.chat-list{flex-direction:row;overflow-x:auto;overflow-y:hidden}.chat-item{min-width:150px;max-width:200px}.chat-list-label{margin:8px 4px 5px}.bubble{max-width:96%}.composer-actions input{max-width:68%}}
      `}</style>
    </Shell>
  );
}
