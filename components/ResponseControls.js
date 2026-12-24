"use client";
import { useState } from "react";
import {supabase} from "../lib/supabase";

const paths = {
  reply: <path d="M10 8 4 14l6 6M4 14h10a6 6 0 0 0 0-12"/>,
  copy: <><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3"/></>,
  share: <><path d="M12 16V3m-5 5 5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></>,
  pin: <><path d="m15 3 6 6-3 1-4 5-1 4-8-8 4-1 5-4z"/><path d="m9 15-6 6"/></>,
  save: <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/>,
  pdf: <><path d="M6 3h8l5 5v13H6zM14 3v6h5"/><path d="M9 15h7m-7 3h5"/></>,
  download: <><path d="M12 3v12m-5-5 5 5 5-5"/><path d="M4 17v3h16v-3"/></>,
  chevron: <path d="m9 6 6 6-6 6"/>
};
function Icon({ name }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
function plain(text) {
  return String(text || "").replace(/^\s{0,3}#{1,6}\s+/gm, "").replace(/\*\*(.*?)\*\*/gs, "$1");
}
async function copyText(text) {
  if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return; }
  const field = document.createElement("textarea"); field.value = text;
  field.style.position = "fixed"; field.style.opacity = "0"; document.body.appendChild(field);
  field.select(); const ok = document.execCommand("copy"); field.remove();
  if (!ok) throw new Error("copy");
}
export default function ResponseControls({ content, meta = {}, onChange, outputMode, conversationId, requestId, onPdf, onReply }) {
  const [notice, setNotice] = useState("");
  async function copy() {
    try { await copyText(plain(content)); setNotice("Copiado"); }
    catch { setNotice("Não foi possível copiar."); }
  }
  async function share() {
    if (navigator.share) {
      try { await navigator.share({ text: plain(content) }); setNotice("Compartilhado"); }
      catch (e) { if (e.name !== "AbortError") await copy(); }
    } else await copy();
  }
  async function toggle(key) {
    const value = !meta[key];
    const synced = await onChange({ [key]: value });
    setNotice(synced ? (value ? (key === "saved" ? "Resposta salva" : "Resposta fixada") : "Marcação removida") : "Guardado neste dispositivo. A sincronização precisa da migração do banco.");
  }
  function download() {
    const url = URL.createObjectURL(new Blob([plain(content)], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "resposta-arthur.txt"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); setNotice("Download preparado");
  }
  async function downloadPdf(){
    setNotice("Gerando arquivo PDF…");
    try{
      const {data}=await supabase.auth.getSession();
      const response=await fetch("/api/relatorio-pdf",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+(data.session?.access_token||"")},body:JSON.stringify({conversationId,requestId})});
      const result=await response.json();
      if(!response.ok||!result.pdf)throw new Error(result.error||"Não consegui gerar o PDF.");
      onPdf?.(result.pdf);setNotice("PDF anexado ao relatório.");
    }catch(e){setNotice(e.message||"Não consegui gerar o PDF.");}
  }
  const actions = [
    ["copy", "Copiar mensagem", copy, false], ["reply", "Responder a esta mensagem", onReply, false], ["share", "Compartilhar", share, false],
    ["pin", meta.pinned ? "Desafixar mensagem" : "Fixar mensagem", () => toggle("pinned"), !!meta.pinned],
    ["save", meta.saved ? "Remover dos salvos" : "Salvar mensagem", () => toggle("saved"), !!meta.saved],
    ["download", "Baixar resposta", download, false], ["pdf","Gerar arquivo PDF",downloadPdf,false]
  ];
  return <div className="response-controls">
    <div className="response-actions" aria-label="Ações da resposta">
      
      {actions.filter(([, , action]) => action).map(([icon, label, action, active]) => <button key={icon} type="button" title={label} aria-label={label} aria-pressed={icon === "pin" || icon === "save" ? active : undefined} className={active ? "selected" : ""} onClick={action}><Icon name={icon}/></button>)}
      {notice && <span className="response-notice" role="status">{notice}</span>}
    </div>
    <style jsx global>{`
      .response-controls{white-space:normal;line-height:1.4}
      .response-thinking{margin:0 0 8px;color:#858791}
      .response-thinking button{display:inline-flex;align-items:center;gap:5px;padding:0;border:0;background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer}
      .response-thinking button span{display:inline-flex;transition:transform .15s}
      .response-thinking button span.expanded{transform:rotate(90deg)}
      .response-thinking button :global(svg){width:13px;height:13px}
      .response-steps{padding:9px 12px;margin-top:7px;border-left:2px solid #8885;font-size:12px;color:#858791}
      .response-steps ul{margin:5px 0;padding-left:18px}
      .response-steps p{margin:5px 0}
      .response-actions{display:flex;align-items:center;flex-wrap:wrap;gap:3px;margin-top:9px;color:#858791}
      .response-actions button{display:grid;place-items:center;width:32px;height:32px;padding:0;border:0;border-radius:8px;background:transparent;color:inherit;cursor:pointer}
      .response-actions button:hover,.response-actions button.selected{background:#8882;color:inherit}
      .response-actions button.selected{color:#4e9c83}
      .response-notice{font-size:11px;margin-left:5px;max-width:100%}
    `}</style>
  </div>;
}

export function ResponseThinking({ meta = {} }) {
  const [expanded, setExpanded] = useState(false);
  const duration = Number(meta.seconds);
  return <div className="response-controls">
    {duration > 0 && <div className="response-thinking">
      <button type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} title="Tempo total da consulta">
        Pensou por {duration}s <span className={expanded ? "expanded" : ""}><Icon name="chevron" /></span>
      </button>
      {expanded && <div className="response-steps"><strong>Etapas da consulta</strong>
        {meta.steps?.length ? <ul>{meta.steps.map((step, index) => <li key={index}>{step}</li>)}</ul> : <p>Tempo total até a resposta ficar pronta.</p>}
      </div>}
    </div>}

  </div>;
}
