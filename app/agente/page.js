"use client";

import { useEffect, useRef, useState } from "react";
import Shell from "../../components/Shell";
import { supabase } from "../../lib/supabase";

const INITIAL = { role: "assistant", content: "Olá! Sou o Agente Arthur. Pergunte sobre os dados disponíveis do sistema ou anexe uma imagem/PDF para eu analisar." };

function instantReply(message, hasFile) {
  if (hasFile) return null;
  const normalized = message.trim().toLocaleLowerCase("pt-BR").replace(/[!?,.\s🙂😊👋]+$/u, "");
  if (/^(oi+|oie+|olá+|ola+|bom dia|boa tarde|boa noite|e aí|eai|iai|iaí|iae|opa|salve|tudo bem|tudo bom)([,!\s]+(tudo( bem| bom| certo)?|como vai))?$/.test(normalized)) {
    return "Oi, Rodrigo! Tudo certo? 😊 O que você precisa resolver hoje? Posso consultar os dados disponíveis ou analisar uma imagem/PDF que você enviar.";
  }
  if (/^(obrigado|obrigada|valeu|obg)$/.test(normalized)) return "Por nada, Rodrigo! Se precisar, é só me chamar.";
  return null;
}

export default function Agente() {
  const [messages, setMessages] = useState([INITIAL]);
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conversationId, setConversationId] = useState("");
  const scrollRef = useRef(null);
  const fileRef = useRef(null);

  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages, busy]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        let id = window.localStorage.getItem("arthur-conversa-id");
        if (!id) { id = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`; window.localStorage.setItem("arthur-conversa-id", id); }
        if (!active) return;
        setConversationId(id);
        const { data, error: loadError } = await supabase.from("arthur_mensagens").select("papel,conteudo,anexo,criado_em").eq("conversa_id", id).order("criado_em", { ascending: true }).limit(200);
        if (!active || loadError || !data?.length) return;
        setMessages(data.map((row) => ({ role: row.papel, content: row.conteudo, fileName: row.anexo?.filename || null })));
      } catch { /* A conversa continua disponível durante esta sessão. */ }
    })();
    return () => { active = false; };
  }, []);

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

  async function send() {
    const prompt = text.trim() || (file ? "Analise o arquivo anexado e resuma as informações importantes." : "");
    if (!prompt || busy) return;
    const userMessage = { role: "user", content: prompt, fileName: file?.name || null };
    const quickReply = instantReply(prompt, Boolean(file));
    if (quickReply) {
      setMessages((old) => [...old, userMessage, { role: "assistant", content: quickReply }]);
      setText("");
      return;
    }
    setBusy(true); setError("");
    const previous = messages.slice(-8).map((m) => ({ role: m.role === "assistant" ? "model" : "user", content: m.fileName ? `${m.content} [arquivo anexado: ${m.fileName}]` : m.content }));
    setMessages((old) => [...old, userMessage]); setText("");
    const upload = file; setFile(null); if (fileRef.current) fileRef.current.value = "";
    try {
      const requestId = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (sessionError || !token) throw new Error("Sua sessão expirou. Entre novamente no Arthur.");
      const response = await fetch("/api/agente", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ requestId, conversationId, message: prompt, history: previous, attachment: upload ? { filename: upload.name, mimeType: upload.mimeType, data: upload.data } : null })
      });
      const raw = await response.text();
      let result;
      try { result = raw ? JSON.parse(raw) : {}; }
      catch {
        if (!response.ok) throw new Error(`O servidor retornou HTTP ${response.status} antes de responder. Confira os Logs da Vercel.`);
        throw new Error("O servidor retornou uma resposta inválida. Confira os Logs da Vercel.");
      }
      if (!response.ok) throw new Error(result.error || "Falha ao consultar o agente.");
      setMessages((old) => [...old, { role: "assistant", content: result.answer || "Não recebi uma resposta." }]);
    } catch (e) {
      setMessages((old) => [...old, { role: "assistant", content: `Não consegui concluir: ${e.message}` }]);
    } finally { setBusy(false); }
  }

  return (
    <Shell titulo="Agente Arthur" sub="Converse sobre os dados da Mega Sul, registre informações com sua autorização e envie imagens ou PDFs para análise.">
      <section style={{ height: "calc(100vh - 150px)", minHeight: 420, display: "flex", flexDirection: "column", border: "1px solid #243247", borderRadius: 10, overflow: "hidden", background: "#111a27" }}>
        <div ref={scrollRef} aria-live="polite" style={{ flex: 1, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          {messages.map((message, index) => (
            <div key={index} style={{ alignSelf: message.role === "user" ? "flex-end" : "flex-start", maxWidth: "88%", whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.5, padding: "10px 13px", borderRadius: 12, border: "1px solid #2a3b52", background: message.role === "user" ? "#1b3a35" : "#182536" }}>
              {message.content}{message.fileName && <div style={{ color: "#a8c7d7", fontSize: 12, marginTop: 6 }}>📎 {message.fileName}</div>}
            </div>
          ))}
          {busy && <div style={{ color: "#9fb0c3", padding: 8 }}>Arthur está consultando…</div>}
        </div>
        <div style={{ borderTop: "1px solid #243247", padding: 12 }}>
          {file && <div style={{ fontSize: 13, color: "#b8d8d1", marginBottom: 8 }}>📎 {file.name} <button type="button" onClick={() => { setFile(null); if (fileRef.current) fileRef.current.value = ""; }} style={{ marginLeft: 8 }}>Remover</button></div>}
          <textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} placeholder="Ex.: Quais contas a receber da Grendene aparecem na última fotografia?" rows={3} maxLength={5000} disabled={busy} style={{ width: "100%", resize: "vertical", background: "#0f1722", color: "#e6edf3", border: "1px solid #33445c", borderRadius: 8, padding: 11, font: "inherit" }} />
          {error && <div style={{ color: "#ff9b9b", marginTop: 7 }}>{error}</div>}
          <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 9 }}>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={selectFile} disabled={busy} style={{ maxWidth: "70%" }} />
            <button type="button" onClick={send} disabled={busy || (!text.trim() && !file)} style={{ marginLeft: "auto", background: "#2f6fed", color: "white", border: 0, borderRadius: 7, padding: "9px 16px", cursor: "pointer" }}>Enviar</button>
          </div>
          <div style={{ color: "#8295ab", fontSize: 12, marginTop: 7 }}>O histórico fica salvo por usuário depois da migração no Supabase. O Arthur só registra ou altera lançamentos quando você pedir. Imagens e PDFs até 3 MB.</div>
        </div>
      </section>
    </Shell>
  );
}
