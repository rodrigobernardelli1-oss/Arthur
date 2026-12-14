"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Shell from "./Shell";
import { supabase } from "../lib/supabase";

const INITIAL = { role: "assistant", content: "Olá! Sou o Agente Arthur. Pergunte sobre os dados disponíveis do sistema ou anexe uma imagem/PDF para eu analisar." };
const FOLDERS = ["💲 Financeiro", "🏭 Produção e OS", "🚚 Logística e Veículos", "📦 Compras e Estoque", "🤝 Comercial e Clientes", "📊 Auditoria e Balanços", "🎨 Conferência de Artes"];
const ALL_FOLDERS = "Todas as pastas";
const ART_INITIAL = { role: "assistant", content: "Bancada de conferência pronta. Anexe a arte final e, se tiver, o gabarito, a ficha ou a OS. Vou comparar os arquivos e organizar o parecer em erros, atenção e itens conferidos." };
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

function isArtworkProviderError(content) {
  return /^(Não consegui concluir:|Não consegui gerar o parecer|O provedor reserva)/i.test(String(content || "")) ||
    /to use free ai gateway credit|add a credit card|insufficient.*credit/i.test(String(content || ""));
}
function renderAssistantText(content) {
  const lines = String(content || "").split("\n");
  return lines.flatMap((line, lineIndex) => {
    const headingMatch = line.match(/^\\s{0,3}#{1,6}\\s+(.*)$/);
    const text = headingMatch ? headingMatch[1] : line;
    const pieces = text.split(/(\\*\\*.+?\\*\\*)/g).filter((part) => part !== "");
    const formatted = pieces.map((part, index) => {
      const boldMatch = part.match(/^\\*\\*(.+)\\*\\*$/s);
      return boldMatch
        ? <strong key={`bold-${lineIndex}-${index}`}>{boldMatch[1]}</strong>
        : <span key={`text-${lineIndex}-${index}`}>{part}</span>;
    });
    const contentLine = headingMatch
      ? <strong className="formatted-heading" key={`heading-${lineIndex}`}>{formatted}</strong>
      : formatted;
    return lineIndex ? [<br key={`break-${lineIndex}`} />, contentLine] : [contentLine];
  });
}

function artworkDisplayContent(content) {
  if (/to use free ai gateway credit|add a credit card/i.test(String(content || ""))) {
    return "Esta tentativa foi encaminhada ao provedor reserva da Vercel, que está pedindo cartão e créditos. Nenhum parecer foi gerado. O Arthur agora prioriza os modelos Gemini configurados; envie a arte novamente para refazer a conferência.";
  }
  return content;
}
export default function ArthurChat({ initialFolder = FOLDERS[0], lockFolder = false, artMode = false, titulo = "Agente Arthur", subtitulo = "Abra uma pasta do módulo, crie chats separados e mantenha o histórico salvo." }) {
  const initialMessage = artMode ? ART_INITIAL : INITIAL;
  const [messages, setMessages] = useState([initialMessage]);
  const [conversations, setConversations] = useState([]);
  const [text, setText] = useState("");
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [switching, setSwitching] = useState(true);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [historyWarning, setHistoryWarning] = useState("");
  const [conversationId, setConversationId] = useState("");
  const [selectedFolder, setSelectedFolder] = useState(initialFolder);
  const [editingId, setEditingId] = useState("");
  const [editingTitle, setEditingTitle] = useState("");
  const scrollRef = useRef(null);
  const fileRef = useRef(null);
  const storageKey = lockFolder ? `arthur-conversa-id:${initialFolder}` : "arthur-conversa-id";

  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages, busy, progress]);

  const loadConversationMessages = useCallback(async (id) => {
    const { data, error: loadError } = await supabase.from("arthur_mensagens")
      .select("papel,conteudo,anexo,criado_em").eq("conversa_id", id).order("criado_em", { ascending: true }).limit(500);
    if (loadError) throw loadError;
    setMessages(data?.length ? data.map((row) => ({ role: row.papel, content: row.conteudo, fileName: Array.isArray(row.anexo) ? row.anexo.map((item) => item.filename).filter(Boolean).join(", ") || null : row.anexo?.filename || null })) : [initialMessage]);
  }, []);

  const refreshConversations = useCallback(async (preferredId) => {
    const { data, error: listError } = await supabase.from("arthur_conversas")
      .select("id,titulo,pasta,criado_em,atualizado_em").order("atualizado_em", { ascending: false }).limit(1000);
    if (listError) throw listError;
    const list = data || [];
    setConversations(list);
    let selectedId = preferredId || window.localStorage.getItem(storageKey);
    if (lockFolder && !list.some((item) => item.id === selectedId && (item.pasta || FOLDERS[0]) === initialFolder)) selectedId = "";
    if (!list.some((item) => item.id === selectedId)) selectedId = lockFolder ? (list.find((item) => (item.pasta || FOLDERS[0]) === initialFolder)?.id || "") : (list[0]?.id || "");
    if (!selectedId) {
      selectedId = newId();
      const newFolder = lockFolder ? initialFolder : FOLDERS[0];
      const { error: createError } = await supabase.from("arthur_conversas").insert({ id: selectedId, titulo: "Nova conversa", pasta: newFolder });
      if (createError) throw createError;
      const created = { id: selectedId, titulo: "Nova conversa", pasta: lockFolder ? initialFolder : FOLDERS[0], criado_em: new Date().toISOString(), atualizado_em: new Date().toISOString() };
      setConversations((old) => [created, ...old]);
    }
    setConversationId(selectedId);
    setSelectedFolder(list.find((item) => item.id === selectedId)?.pasta || (lockFolder ? initialFolder : FOLDERS[0]));
    window.localStorage.setItem(storageKey, selectedId);
    await loadConversationMessages(selectedId);
  }, [initialFolder, initialMessage, loadConversationMessages, lockFolder, storageKey]);

  useEffect(() => {
    let active = true;
    (async () => {
      try { await refreshConversations(); }
      catch (e) {
        if (!active) return;
        const fallbackId = window.localStorage.getItem(storageKey) || newId();
        window.localStorage.setItem(storageKey, fallbackId);
        setConversationId(fallbackId);
        setHistoryWarning("Para salvar e alternar entre vários chats, execute a migração atual do Arthur no SQL Editor do Supabase.");
      } finally { if (active) setSwitching(false); }
    })();
    return () => { active = false; };
  }, [refreshConversations]);

  async function createConversation(folderName = lockFolder ? initialFolder : (selectedFolder === ALL_FOLDERS ? FOLDERS[0] : selectedFolder)) {
    if (busy || switching) return;
    setError(""); setHistoryWarning("");
    const id = newId();
    const createdAt = new Date().toISOString();
    const { error: createError } = await supabase.from("arthur_conversas").insert({ id, titulo: "Nova conversa", pasta: folderName });
    if (createError) {
      setHistoryWarning("Não foi possível criar o chat no Supabase. Execute a migração atual do Arthur e tente novamente.");
      return;
    }
    setConversations((old) => [{ id, titulo: "Nova conversa", pasta: folderName, criado_em: createdAt, atualizado_em: createdAt }, ...old]);
    setSelectedFolder(folderName);
    setConversationId(id); window.localStorage.setItem(storageKey, id);
    setMessages([initialMessage]); setText(""); setFiles([]);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function openConversation(id) {
    if (id === conversationId || busy || switching) return;
    setSwitching(true); setError(""); setHistoryWarning("");
    try {
      await loadConversationMessages(id);
      setConversationId(id); window.localStorage.setItem(storageKey, id);
      setSelectedFolder(conversations.find((item) => item.id === id)?.pasta || (lockFolder ? initialFolder : FOLDERS[0]));
      setText(""); setFiles([]); if (fileRef.current) fileRef.current.value = "";
    } catch (e) { setError(`Não consegui abrir esse chat: ${e.message}`); }
    finally { setSwitching(false); }
  }

  async function chooseFolder(folderName) {
    if (lockFolder) return;
    setSelectedFolder(folderName);
    if (folderName === ALL_FOLDERS) return;
    const latest = conversations.find((item) => (item.pasta || FOLDERS[0]) === folderName);
    if (latest) await openConversation(latest.id);
    else await createConversation(folderName);
  }

  async function saveConversationTitle(id) {
    const title = editingTitle.trim().slice(0, 100);
    if (!title) { setEditingId(""); return; }
    const { data, error: renameError } = await supabase.from("arthur_conversas").update({ titulo: title, atualizado_em: new Date().toISOString() }).eq("id", id).select("id").maybeSingle();
    if (renameError || !data) {
      setHistoryWarning("Não consegui salvar o nome do chat. Confira se a migração de conversas foi executada no Supabase.");
      return;
    }
    setConversations((old) => old.map((item) => item.id === id ? { ...item, titulo: title } : item));
    setEditingId(""); setEditingTitle("");
  }

  async function selectFile(event) {
    const selected = Array.from(event.target.files || []);
    setError("");
    if (!selected.length) return;
    if (!artMode && selected.length > 1) { setError("Anexe um arquivo por vez neste chat."); event.target.value = ""; return; }
    if (artMode && files.length + selected.length > 3) { setError("Na conferência, anexe até 3 arquivos por rodada."); event.target.value = ""; return; }
    if (selected.some((item) => !["image/png", "image/jpeg", "image/webp", "application/pdf"].includes(item.type))) {
      setError("Use imagens PNG/JPEG/WebP ou PDFs."); event.target.value = ""; return;
    }
    const totalSize = [...files, ...selected].reduce((sum, item) => sum + (item.raw?.size || item.size || 0), 0);
    if (artMode ? totalSize > 12 * 1024 * 1024 : selected[0].size > 3 * 1024 * 1024) {
      setError(artMode ? "O conjunto de arquivos pode ter até 12 MB por conferência." : "O arquivo deve ter até 3 MB.");
      event.target.value = ""; return;
    }
    try {
      const prepared = await Promise.all(selected.map(async (item) => {
        if (artMode) return { raw: item, name: item.name, mimeType: item.type, size: item.size };
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(item);
        });
        return { name: item.name, mimeType: item.type, data: String(dataUrl).split(",")[1], size: item.size };
      }));
      setFiles((old) => [...old, ...prepared]);
      event.target.value = "";
    } catch { setError("Não consegui ler esses arquivos."); }
  }

  function removeFile(index) {
    setFiles((old) => old.filter((_, itemIndex) => itemIndex !== index));
    if (fileRef.current) fileRef.current.value = "";
  }

  async function saveQuickTurn(userMessage, assistantMessage) {
    if (!conversationId) return;
    const current = conversations.find((item) => item.id === conversationId);
    const title = !current || current.titulo === "Nova conversa" ? userMessage.content.slice(0, 72) : current.titulo;
    const folderName = current?.pasta || (selectedFolder === ALL_FOLDERS ? FOLDERS[0] : selectedFolder);
    const requestId = newId();
    const now = new Date().toISOString();
    const [conv, saved] = await Promise.all([
      supabase.from("arthur_conversas").upsert({ id: conversationId, titulo: title, pasta: folderName, atualizado_em: now }, { onConflict: "id" }),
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
    const prompt = text.trim() || (files.length ? (artMode ? "Confira os arquivos anexados. Compare a arte com as referências e apresente o parecer técnico." : "Analise o arquivo anexado e resuma as informações importantes.") : "");
    if (!prompt || busy || switching) return;
    const upload = files;
    const fileNames = upload.map((item) => item.name).join(", ");
    const userMessage = { role: "user", content: prompt, fileName: fileNames || null };
    const quickReply = instantReply(prompt, upload.length > 0);
    if (quickReply) {
      const assistantMessage = { role: "assistant", content: quickReply };
      setMessages((old) => [...old, userMessage, assistantMessage]); setText("");
      await saveQuickTurn(userMessage, assistantMessage);
      return;
    }
    setBusy(true); setProgress(upload.length ? (artMode ? "Preparando os arquivos para a conferência…" : "Preparando o arquivo para análise…") : "Entendendo sua solicitação…"); setError("");
    const previous = messages.slice(-12).map((m) => ({ role: m.role === "assistant" ? "model" : "user", content: m.fileName ? `${m.content} [arquivo(s) anexado(s): ${m.fileName}]` : m.content }));
    setMessages((old) => [...old, userMessage]); setText("");
    setFiles([]); if (fileRef.current) fileRef.current.value = "";
    const requestId = newId();
    let conversationTitle = "";
    let folderName = "";
    try {
      const current = conversations.find((item) => item.id === conversationId);
      conversationTitle = !current || current.titulo === "Nova conversa" ? prompt.slice(0, 72) : current.titulo;
      folderName = current?.pasta || (selectedFolder === ALL_FOLDERS ? FOLDERS[0] : selectedFolder);
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      const userId = sessionData?.session?.user?.id;
      if (sessionError || !token || !userId) throw new Error("Sua sessão expirou. Entre novamente no Arthur.");

      let attachments = [];
      if (artMode) {
        for (let index = 0; index < upload.length; index++) {
          const item = upload[index];
          setProgress(`Enviando arquivo ${index + 1} de ${upload.length} para conferência segura…`);
          const safeName = item.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100) || "arquivo";
          const storagePath = `${userId}/${conversationId}/${requestId}-${index}-${safeName}`;
          const { error: storageError } = await supabase.storage.from("arthur-arte").upload(storagePath, item.raw, {
            contentType: item.mimeType, upsert: false, cacheControl: "3600"
          });
          if (storageError) throw new Error(`Não consegui guardar o arquivo no Supabase Storage. Confira a configuração do módulo de artes. (${storageError.message})`);
          attachments.push({ filename: item.name, mimeType: item.mimeType, size: item.size, storagePath });
        }
      } else {
        attachments = upload.map((item) => ({ filename: item.name, mimeType: item.mimeType, size: item.size, data: item.data }));
      }

      const savedUserTurn = await supabase.from("arthur_mensagens").upsert({
        conversa_id: conversationId, request_id: requestId, papel: "user", conteudo: prompt,
        anexo: artMode ? attachments.map(({ filename, mimeType, storagePath }) => ({ filename, mimeType, storagePath })) : (attachments[0] ? { filename: attachments[0].filename, mimeType: attachments[0].mimeType } : null)
      }, { onConflict: "request_id,papel", ignoreDuplicates: true });
      const savedConversation = await supabase.from("arthur_conversas").upsert({
        id: conversationId, titulo: conversationTitle, pasta: folderName, atualizado_em: new Date().toISOString()
      }, { onConflict: "id" });
      if (savedUserTurn.error || savedConversation.error) {
        setHistoryWarning("Sua mensagem está sendo consultada, mas ainda não consegui salvá-la no histórico. Confira a migração do Supabase.");
      } else {
        setConversations((old) => old.map((item) => item.id === conversationId ? { ...item, titulo: conversationTitle, atualizado_em: new Date().toISOString() } : item));
      }
      const response = await fetch("/api/agente", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream", Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(285000),
        body: JSON.stringify({ requestId, conversationId, conversationTitle, folder: folderName, message: prompt, history: previous, attachment: artMode ? null : (attachments[0] || null), attachments: artMode ? attachments : undefined })
      });
      const result = await readAgentStream(response);
      setMessages((old) => [...old, { role: "assistant", content: result.answer || "Não recebi uma resposta." }]);
      if (result.historySaved === false) setHistoryWarning(artMode ? "O parecer chegou, mas não foi gravado no histórico compartilhado. Execute a migração 04_arthur_conferencias_arte.sql no Supabase e tente novamente." : "A resposta chegou, mas o histórico não foi salvo. Confira se a migração do Supabase foi executada.");
      setConversations((old) => old.map((item) => item.id === conversationId ? { ...item, titulo: conversationTitle, atualizado_em: new Date().toISOString() } : item).sort((a, b) => b.atualizado_em.localeCompare(a.atualizado_em)));
    } catch (e) {
      const failureMessage = e.name === "TimeoutError" || e.name === "AbortError"
        ? "A consulta excedeu o tempo de resposta e foi encerrada. Sua mensagem ficou salva; tente novamente em instantes."
        : `Não consegui concluir: ${e.message}`;
      setMessages((old) => [...old, { role: "assistant", content: failureMessage }]);
      if (conversationId && requestId) {
        const saved = await supabase.from("arthur_mensagens").upsert({ conversa_id: conversationId, request_id: requestId, papel: "assistant", conteudo: failureMessage }, { onConflict: "request_id,papel", ignoreDuplicates: true });
        if (saved.error) setHistoryWarning("A resposta de erro não foi salva. Confira a migração do Supabase.");
      }
    } finally { setBusy(false); setProgress(""); }
  }

  const visibleConversations = lockFolder
    ? conversations.filter((item) => (item.pasta || FOLDERS[0]) === initialFolder)
    : selectedFolder === ALL_FOLDERS ? conversations : conversations.filter((item) => (item.pasta || FOLDERS[0]) === selectedFolder);

  return (
    <Shell titulo={titulo} sub={subtitulo}>
      <div className={"agent-layout " + (artMode ? "art-layout" : "")}>
        <aside className="chat-sidebar">
          <button type="button" className={"new-chat " + (artMode ? "art-new-chat" : "")} onClick={createConversation} disabled={busy || switching}>{artMode ? "＋ Nova conferência" : "＋ Nova conversa"}</button>
          {!lockFolder ? <><div className="chat-list-label">Pastas</div>
          <div className="folder-list">
            <button type="button" className={`folder-item ${selectedFolder === ALL_FOLDERS ? "active" : ""}`} onClick={() => chooseFolder(ALL_FOLDERS)} disabled={busy || switching}>Todas as pastas</button>
            {FOLDERS.map((folderName) => <button key={folderName} type="button" className={`folder-item ${selectedFolder === folderName ? "active" : ""}`} onClick={() => chooseFolder(folderName)} disabled={busy || switching}>{folderName}</button>)}
          </div></> : <div className="chat-list-label">Histórico de conferências</div>}
          {!lockFolder && <div className="chat-list-label">Seus chats</div>}
          <div className="chat-list">
            {visibleConversations.map((item) => <div key={item.id} className={`chat-row ${item.id === conversationId ? "active" : ""}`}>
              {editingId === item.id ? <div className="rename-row">
                <input aria-label="Nome do chat" autoFocus value={editingTitle} maxLength={100} onChange={(event) => setEditingTitle(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") saveConversationTitle(item.id); if (event.key === "Escape") setEditingId(""); }} />
                <button type="button" title="Salvar nome" onClick={() => saveConversationTitle(item.id)}>✓</button>
              </div> : <>
                <button type="button" title={item.titulo} onClick={() => openConversation(item.id)} className="chat-item" disabled={busy || switching}>{item.titulo || "Nova conversa"}</button>
                <button type="button" className="edit-chat" title="Editar nome do chat" aria-label={`Editar nome: ${item.titulo || "Nova conversa"}`} onClick={() => { setEditingId(item.id); setEditingTitle(item.titulo || ""); }} disabled={busy || switching}>✏️</button>
              </>}
            </div>)}
            {!visibleConversations.length && <div className="empty-chats">Nenhum chat nesta pasta. Crie uma conversa para começar.</div>}
          </div>
        </aside>
        <section className={"chat-panel " + (artMode ? "art-panel" : "")}>
          {artMode && <div className="art-overview">
            <div className="art-overview-heading"><span className="art-icon">✦</span><div><strong>Bancada de Conferência Mega Sul</strong><small>Envie até 3 arquivos para uma revisão técnica comparativa.</small></div></div>
            <div className="art-steps"><span><b>1</b> Arquivos e REF</span><i></i><span><b>2</b> Faca, medidas e impressão</span><i></i><span><b>3</b> Parecer final</span></div>
            <div className="art-legend"><span className="legend-title">Legenda do parecer</span><span><b className="dot red"></b> Erro crítico · não liberar</span><span><b className="dot yellow"></b> Atenção · confirmar</span><span><b className="dot green"></b> Conferido · corresponde</span></div>
          </div>}
          {historyWarning && <div className="history-warning">{historyWarning}</div>}
          <div ref={scrollRef} aria-live="polite" className="message-list">
            {messages.map((message, index) => {
              const artworkFailure = artMode && message.role === "assistant" && index > 0 && isArtworkProviderError(message.content);
              const artworkResult = artMode && message.role === "assistant" && index > 0 && !artworkFailure;
              return <div key={`${conversationId}-${index}`} className={`bubble ${message.role === "user" ? "user-bubble" : "assistant-bubble"} ${artworkResult ? "art-report" : ""} ${artworkFailure ? "art-failure" : ""}`}>
                {artworkResult && <div className="report-heading"><span>📋</span><strong>PARECER DA CONFERÊNCIA</strong><small>Arthur · Revisão técnica</small></div>}
                {artworkFailure && <div className="report-heading failure-heading"><span>⚠️</span><strong>CONSULTA NÃO CONCLUÍDA · SEM PARECER</strong></div>}
                <div>{message.role === "assistant" ? renderAssistantText(artworkFailure ? artworkDisplayContent(message.content) : message.content) : (artworkFailure ? artworkDisplayContent(message.content) : message.content)}</div>{message.fileName && <div className="file-name">📎 {message.fileName}</div>}
              </div>;
            })}
            {(busy || switching) && <div className="working" aria-live="polite"><span className="spinner" />{switching ? "Abrindo conversa…" : progress || "Arthur está trabalhando…"}</div>}
          </div>
          <div className={"composer " + (artMode ? "art-composer" : "")}>
            {files.length > 0 && <div className="attached-files">{files.map((item, index) => <div className="attached-file" key={item.name + "-" + index}>📎 {item.name}<span>{artMode ? (item.size / 1024 / 1024).toFixed(1) + " MB" : ""}</span><button type="button" onClick={() => removeFile(index)} disabled={busy || switching}>Remover</button></div>)}</div>}
            <textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} placeholder={artMode ? "Ex.: Confira se a arte corresponde à REF, à faca e ao gabarito. Aponte erros e diga se pode liberar." : "Ex.: Quais contas a receber da Grendene aparecem na última fotografia?"} rows={3} maxLength={5000} disabled={busy || switching} />
            {error && <div role="alert" className="error-text">{error}</div>}
            <div className="composer-actions">
              <label className="attach-button" htmlFor="arthur-attachment">{artMode ? "＋ Anexar arte / referência" : "📎 Anexar arquivo"}</label>
              <input id="arthur-attachment" ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,application/pdf" multiple={artMode} onChange={selectFile} disabled={busy || switching} />
              <button type="button" className="send-button" onClick={send} disabled={busy || switching || (!text.trim() && files.length === 0)}>{artMode ? "Gerar parecer" : "Enviar"}</button>
            </div>
            <div className="footer-note">{artMode ? "Até 3 arquivos · 12 MB no total. Os anexos ficam privados no Supabase para análise." : "O Arthur mostra as etapas e encerra a consulta com uma resposta ou um erro claro. Imagens e PDFs até 3 MB."}</div>
          </div>
        </section>
      </div>
      <style jsx>{`
        .agent-layout{height:calc(100vh - 146px);min-height:540px;display:grid;grid-template-columns:252px minmax(0,1fr);gap:12px;color:#ececf1}
        .chat-sidebar,.chat-panel{min-height:0;border:1px solid #282a31;border-radius:14px;background:#111318;overflow:hidden}
        .chat-sidebar{display:flex;flex-direction:column;padding:12px;background:#101115}
        .new-chat{width:100%;text-align:left;background:#191a20;color:#ececf1;border:1px solid #30323a;border-radius:10px;padding:10px 12px;cursor:pointer;font:inherit;font-size:13px;transition:background .16s,border-color .16s}
        .new-chat:hover,.chat-item:hover,.folder-item:hover{background:#202127}
        .chat-list-label{margin:19px 9px 8px;color:#858792;font-size:10px;text-transform:uppercase;letter-spacing:.1em;font-weight:650}
        .folder-list{overflow-y:auto;max-height:42%;display:flex;flex-direction:column;gap:2px}
        .folder-item{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;border:0;border-radius:8px;background:transparent;color:#b8b9c1;padding:8px 10px;cursor:pointer;font:inherit;font-size:12.5px;transition:background .16s,color .16s}
        .folder-item.active{background:#24252c;color:#f4f4f6}
        .folder-item:disabled,.chat-item:disabled,.new-chat:disabled,.edit-chat:disabled{opacity:.6;cursor:wait}
        .chat-list{overflow-y:auto;display:flex;flex-direction:column;gap:2px}
        .chat-row{display:flex;align-items:center;gap:3px;border-radius:8px;transition:background .16s}
        .chat-row.active{background:#222329}
        .chat-item{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;border:0;border-radius:8px;background:transparent;color:#b8b9c1;padding:9px 10px;cursor:pointer;font:inherit;font-size:12.5px}
        .chat-row.active .chat-item{color:#f4f4f6}
        .edit-chat,.rename-row button{border:0;border-radius:7px;background:transparent;color:#8e9099;padding:6px;cursor:pointer}
        .edit-chat:hover,.rename-row button:hover{background:#33343b;color:#fff}
        .rename-row{display:flex;width:100%;gap:4px;padding:3px}
        .rename-row input{min-width:0;flex:1;background:#191a20;color:#f2f2f5;border:1px solid #444650;border-radius:7px;padding:7px;font:inherit;font-size:12px}
        .empty-chats{padding:10px;color:#777984;font-size:12px;line-height:1.5}
        .chat-panel{display:flex;flex-direction:column;background:#111318}
        .history-warning{padding:10px 14px;background:#332b1b;color:#edd58e;border-bottom:1px solid #514429;font-size:12px}
        .message-list{flex:1;overflow-y:auto;padding:clamp(18px,3vw,34px);display:flex;flex-direction:column;gap:18px;scrollbar-color:#383a42 transparent;scrollbar-width:thin}
        .bubble{max-width:min(820px,88%);white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.72;padding:9px 0;border:0;font-size:14px;color:#e4e4e8}
        .assistant-bubble{align-self:center;width:min(820px,100%);background:transparent}
        .user-bubble{align-self:flex-end;max-width:min(720px,82%);background:#24252b;color:#f2f2f4;border:1px solid #303139;border-radius:18px;padding:11px 16px;line-height:1.6}
        .file-name{color:#a7c6d4;font-size:12px;margin-top:7px}
        .working{align-self:center;width:min(820px,100%);display:flex;align-items:center;gap:10px;color:#a7a8b1;padding:8px 0;font-size:12.5px}
        .spinner{width:15px;height:15px;border:2px solid #3b3d45;border-top-color:#d0d0d7;border-radius:50%;animation:spin .8s linear infinite;flex:none}
        @keyframes spin{to{transform:rotate(360deg)}}
        .composer{border-top:1px solid #24252c;padding:13px clamp(14px,2vw,24px) 12px;background:#111318}
        textarea{width:100%;min-height:64px;resize:vertical;background:#1b1c22;color:#ededf0;border:1px solid #34363e;border-radius:16px;padding:14px 16px;font:inherit;font-size:13.5px;line-height:1.55;outline:none;transition:border-color .15s,box-shadow .15s}
        textarea:focus{border-color:#666874;box-shadow:0 0 0 2px #ffffff0b}
        textarea::placeholder{color:#777984}
        textarea:disabled{opacity:.7}
        .composer-actions{display:flex;gap:9px;align-items:center;margin-top:9px}
        .composer-actions input{max-width:70%}
        .send-button{margin-left:auto;background:#ececf0;color:#191a1e;border:0;border-radius:9px;padding:9px 15px;cursor:pointer;font:inherit;font-size:12.5px;font-weight:600;transition:opacity .15s,transform .15s}
        .send-button:hover:not(:disabled){opacity:.88;transform:translateY(-1px)}
        .send-button:disabled{opacity:.45;cursor:wait}
        .attached-file{font-size:13px;color:#d2e3dc;margin-bottom:8px}
        .attached-file button{margin-left:8px}
        .footer-note{color:#777984;font-size:11px;margin-top:8px}
        .error-text{color:#ff9b9b;margin-top:7px;font-size:12.5px}
        .attached-files{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:9px}
        .attached-file{display:flex;align-items:center;gap:8px;font-size:12px;color:#d7e7df;margin-bottom:0;padding:7px 10px;border:1px solid #3a4641;border-radius:9px;background:#191d1c}
        .attached-file span{color:#898b94}
        .attached-file button{margin-left:4px;border:0;background:transparent;color:#b6b7be;cursor:pointer;font-size:11px}
        .attach-button{display:inline-flex;align-items:center;min-height:34px;padding:7px 10px;border:1px solid #34363e;border-radius:9px;color:#d3d3d9;background:#191a20;cursor:pointer;font-size:12px;transition:background .15s}
        .attach-button:hover{background:#24252b}
        .composer-actions input[type=file]{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
        .art-overview{padding:15px 18px;border-bottom:1px solid #292b32;background:#15171c}
        .art-overview-heading{display:flex;align-items:center;gap:11px}
        .art-icon{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:#24282a;color:#8bdac5;font-size:20px}
        .art-overview-heading strong{display:block;font-size:14px;color:#f0f0f3;font-weight:600}
        .art-overview-heading small{display:block;margin-top:4px;color:#a1a2aa;font-size:11.5px}
        .art-steps{display:flex;align-items:center;gap:10px;margin:13px 0;color:#c4c5cb;font-size:10.5px}
        .art-steps span{display:flex;align-items:center;gap:6px;white-space:nowrap}
        .art-steps b{display:grid;place-items:center;width:18px;height:18px;border-radius:50%;background:#292d30;color:#b5e7db;font-size:10px}
        .art-steps i{height:1px;min-width:16px;flex:1;background:#36383f}
        .art-legend{display:flex;flex-wrap:wrap;gap:8px 15px;align-items:center;border-top:1px solid #2a2c32;padding-top:10px;color:#b8b9c1;font-size:10.5px}
        .legend-title{color:#858791;text-transform:uppercase;letter-spacing:.07em;font-size:9px;font-weight:650}
        .dot{display:inline-block;width:8px;height:8px;margin-right:5px;border-radius:50%}
        .dot.red{background:#ef7779}
        .dot.yellow{background:#efc66d}
        .dot.green{background:#60c89b}
        .art-report{max-width:min(900px,100%);align-self:center;background:#171a20;border:1px solid #303640;border-radius:14px;padding:15px 17px;box-shadow:none}
        .art-failure{max-width:min(900px,100%);align-self:center;background:#241d20;border:1px solid #5d3b40;border-radius:14px;padding:15px 17px;color:#f5d7d9}
        .failure-heading{color:#f1a3a5;border-bottom-color:#473237}
        .report-heading{display:flex;align-items:center;gap:8px;margin:-1px 0 10px;padding-bottom:9px;border-bottom:1px solid #303640;color:#d4e1e4}
        .report-heading strong{font-size:10px;letter-spacing:.08em;font-weight:650}
        .report-heading small{margin-left:auto;color:#9298a2;font-size:10.5px}
        .art-composer{background:#111318}
        .art-composer textarea{min-height:76px;border-color:#34363e}
        .art-new-chat{border-color:#3a3c43;background:#1c1d22}
        .art-panel .message-list{gap:14px}
        .agent-layout button:focus-visible,.agent-layout input:focus-visible,.agent-layout textarea:focus-visible,.attach-button:focus-visible{outline:2px solid #9a9ca8;outline-offset:2px}
        @media(max-width:900px){.agent-layout{grid-template-columns:220px minmax(0,1fr);gap:9px}}
        @media(max-width:760px){.agent-layout{grid-template-columns:1fr;grid-template-rows:190px minmax(340px,1fr);height:calc(100vh - 138px);min-height:520px}.chat-sidebar{padding:8px}.folder-list,.chat-list{flex-direction:row;overflow-x:auto;overflow-y:hidden;max-height:none}.folder-item{min-width:max-content}.chat-row{min-width:160px;max-width:230px}.chat-list-label{margin:8px 4px 5px}.bubble{max-width:96%}.user-bubble{max-width:88%}.composer-actions input{max-width:68%}.art-steps{align-items:flex-start;flex-direction:column;gap:7px}.art-steps i{display:none}.art-legend{gap:8px 12px}.legend-title{width:100%}.art-report,.art-failure{max-width:100%}}

      `}</style>
    </Shell>
  );
}
