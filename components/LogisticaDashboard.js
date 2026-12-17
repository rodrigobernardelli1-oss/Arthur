"use client";
import { useEffect, useMemo, useState } from "react";
import Shell from "./Shell";
import { RegistrosSetor } from "./AcoesArthur";
import { supabase } from "../lib/supabase";
import { importLogistics, loadLogistics, readLogisticsFile } from "../lib/logistica-historico";

function quoteBlocks(messages) {
  return messages.filter(m => m.papel === "assistant").flatMap(m => {
    const text = m.conteudo || "";
    const sections = text.split(/(?=🚚\s*COTAÇÃO FRETE)/i);
    return sections.filter(s => /^🚚\s*COTAÇÃO FRETE/i.test(s.trim()) && /DADOS DA CARGA/i.test(s))
      .map((s, i) => ({ id: m.id + "-" + i, text: s.trim(), chatId: m.chatId, date: m.anexo?.data_original || "" }));
  }).reverse();
}
export default function LogisticaDashboard() {
  const [data, setData] = useState({ chats: [], messages: [] });
  const [knowledge, setKnowledge] = useState([]);
  const [tab, setTab] = useState("Cotações");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("Carregando histórico…");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);
  async function refresh() {
    const result = await loadLogistics(); setData(result);
    const rows = [];
    for (let offset=0;;offset+=500) {
      const { data: page, error } = await supabase.from("arthur_base_conhecimento")
        .select("id,titulo,conteudo,arquivo_nome,criado_em").eq("empresa_id","MEGA_SUL")
        .eq("modulo","🚚 Logística e Veículos").eq("ativo",true).order("id").range(offset,offset+499);
      if (error) throw new Error(error.message);
      rows.push(...(page || [])); if (!page || page.length < 500) break;
    }
    setKnowledge(rows);
  }
  useEffect(() => { refresh().then(() => setStatus("")).catch(e => setStatus("Não consegui consultar o banco: " + e.message)); }, []);
  async function choose(event) {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    setPending(null);
    try { const parsed = await readLogisticsFile(file); setPending(parsed); setStatus("Arquivo preparado. Confira a origem antes de importar."); }
    catch (e) { setStatus(e.message); }
  }
  async function save() {
    if (!pending || busy) return;
    setBusy(true);
    try {
      await importLogistics(pending, setStatus);
      await refresh(); setPending(null); setStatus("Importação concluída no banco e no chat. Registros idênticos foram preservados.");
    } catch (e) { setStatus("Importação incompleta: " + e.message); }
    finally { setBusy(false); }
  }
  const quotes = useMemo(() => quoteBlocks(data.messages), [data.messages]);
  const matches = text => String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()
    .includes(query.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase());
  const history = data.messages.length ? data.messages : knowledge.map(k => ({ id:k.id, papel:"base", conteudo:k.conteudo, anexo:null }));
  const vehicle = history.filter(m => /fiorino|creta|abastec|manuten[cç][aã]o|combust[ií]vel|expedi[cç][aã]o|ve[ií]culo|ateli[eê]/i.test(m.conteudo || ""));
  const cards = tab === "Cotações" ? quotes : (tab === "Veículos e expedições" ? vehicle : history).map(m => ({
    id:m.id, text:m.conteudo, chatId:m.chatId, date:m.anexo?.data_original || "", role:m.papel
  })).reverse();
  const filtered = cards.filter(c => matches(c.text));
  return <Shell titulo="🚚 Logística e Veículos" sub="Histórico de fretes, veículos e expedições da Mega Sul.">
    <RegistrosSetor setor="logistica" />
    <div className="log-dashboard">
      <div className="log-head"><div><strong>Base de Logística</strong><p>{data.messages.length} mensagens no chat · {knowledge.length} partes na base de conhecimento</p></div>
        <a href="/agente">Abrir Agente Arthur ↗</a></div>
      <div className="log-import"><label>Importar histórico de Logística <input type="file" accept=".json,application/json" disabled={busy} onChange={choose}/></label>
        <small>Selecione o JSON de Logística do backup. O histórico fica na sua conta.</small>
        {pending && <div><p>{pending.messages.length} mensagens · {pending.source}</p><button type="button" disabled={busy} onClick={save}>Importar para banco e chat</button></div>}
        {status && <p role="status">{status}</p>}
      </div>
      <div className="log-tabs">{["Cotações","Veículos e expedições","Histórico completo"].map(t => <button type="button" key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</div>
      <input className="log-search" placeholder="Buscar fornecedor, rota, veículo ou documento…" value={query} onChange={e=>setQuery(e.target.value)}/>
      <p className="log-note">Registros históricos. Valores da mercadoria e do frete são distintos. Confira a fonte antes de tratar um registro como atual.</p>
      {data.chats.map(chat => <a className="log-chat-link" key={chat.id} href={"/agente?conversa="+encodeURIComponent(chat.id)}>Abrir conversa importada ↗</a>)}
      {!filtered.length && <p>{tab==="Cotações" && !data.messages.length ? "Importe a conversa para organizar as cotações. O conhecimento já disponível pode ser consultado em Histórico completo." : "Nenhum registro encontrado nesta seleção."}</p>}
      <div className="log-cards">{filtered.map((c,i) => <details key={c.id || i} className="log-card" open={tab==="Cotações" && i===0}>
        <summary>{String(c.text || "").split("\n").find(s=>s.trim())?.slice(0,110) || "Registro"} <small>{c.date || "Histórico"}</small></summary>
        <pre>{c.text}</pre>{c.chatId && <a href={"/agente?conversa="+encodeURIComponent(c.chatId)}>Ver no chat ↗</a>}
      </details>)}</div>
    </div>
    <style jsx>{`
      .log-dashboard{display:flex;flex-direction:column;gap:14px;color:var(--text,inherit)}
      .log-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
      .log-head strong{font-size:22px}.log-head p,.log-note,.log-import small{font-size:13px;opacity:.75;margin:5px 0}
      .log-import,.log-card{border:1px solid #8885;border-radius:12px;padding:14px;background:#8881}
      .log-import label,.log-import small{display:block}.log-import input{display:block;margin:8px 0;max-width:100%}
      button,.log-chat-link{border:1px solid #8885;border-radius:9px;padding:8px 12px;background:#8881;color:inherit;cursor:pointer;font:inherit}
      .log-tabs{display:flex;gap:6px;flex-wrap:wrap}.log-tabs button[aria-pressed="true"]{background:#348573;color:white}
      .log-search{width:100%;box-sizing:border-box;padding:11px;border:1px solid #8885;border-radius:10px;background:transparent;color:inherit;font:inherit}
      .log-cards{display:grid;gap:9px}.log-card summary{cursor:pointer;font-weight:600;overflow-wrap:anywhere}
      .log-card small{font-weight:400;opacity:.65}.log-card pre{font:inherit;font-size:13px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}
      .log-chat-link{align-self:flex-start;text-decoration:none}
    `}</style>
  </Shell>;
}

