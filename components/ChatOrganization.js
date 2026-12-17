"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

export function useChatOrganization({ conversations, setConversations, onHide, onDeleted, warn, ready }) {
  const [target,setTarget]=useState(null), [now,setNow]=useState(0);
  const [working,setWorking]=useState(false);
  const inFlight=useRef(new Set()), retry=useRef({}), deadlines=useRef({}), loadingTimes=useRef(new Set()), callbacks=useRef({onDeleted,warn});
  const keyFor=c=>c.id+"|"+c.excluir_apos;
  callbacks.current={onDeleted,warn};
  const pending=conversations.filter(c=>c.excluir_apos);
  function change(id,patch) {
    setConversations(old=>old.map(c=>c.id===id?{...c,...patch}:c));
  }
  async function update(id,patch) {
    if (!ready) { warn("Aplique a migração de organização de chats no Supabase."); return false; }
    const {data,error}=await supabase.from("arthur_conversas").update(patch).eq("id",id).select("id").maybeSingle();
    if(error || !data) { warn("Não consegui atualizar o chat. Confira sua sessão e tente novamente."); return false; }
    change(id,patch); return true;
  }
  async function pin(c) { await update(c.id,{fixado_em:c.fixado_em?null:new Date().toISOString()}); }
  async function archive(c) {
    const value=c.arquivado_em?null:new Date().toISOString();
    if(await update(c.id,{arquivado_em:value}) && value) await onHide(c.id);
  }
  async function schedule() {
    if(!target || working) return;
    setWorking(true);
    const {data,error}=await supabase.rpc("arthur_agendar_exclusao",{p_id:target.id});
    if(error || !data) warn("Não consegui agendar a exclusão. Confira a migração do Supabase.");
    else {
      const start=performance.now();
      deadlines.current[target.id+"|"+data]=start+10000;
      change(target.id,{excluir_apos:data});
      setNow(start); setTarget(null);
      await onHide(target.id);
    }
    setWorking(false);
  }
  async function undo(id) {
    const {data,error}=await supabase.rpc("arthur_desfazer_exclusao",{p_id:id});
    if(error || !data) { warn("O prazo para desfazer pode ter terminado. Atualize a lista para conferir."); return; }
    change(id,{excluir_apos:null});
  }
  useEffect(()=>{
    if(!ready || !pending.length) return;
    let active=true;
    const tick=()=>{
      const time=performance.now(); setNow(time);
      for(const c of pending) {
        const key=keyFor(c);
        if(deadlines.current[key]===undefined) {
          if(!loadingTimes.current.has(key)) {
            loadingTimes.current.add(key);
            supabase.rpc("arthur_tempo_exclusao",{p_id:c.id}).then(({data,error})=>{
              if(active) {
                const remaining=error || data==null ? 10000 : Math.max(0,Math.min(10000,Number(data)));
                deadlines.current[key]=performance.now()+remaining;
                setNow(performance.now());
              }
            }).finally(()=>loadingTimes.current.delete(key));
          }
          continue;
        }
        if(time < deadlines.current[key] || inFlight.current.has(c.id) || time < (retry.current[c.id]||0)) continue;
        inFlight.current.add(c.id);
        supabase.rpc("arthur_finalizar_exclusao",{p_id:c.id}).then(({data,error})=>{
          if(!error && data) {
            delete deadlines.current[key];
            setConversations(old=>old.filter(x=>x.id!==c.id));
            callbacks.current.onDeleted(c.id);
          } else {
            if(!error) {
              void supabase.from("arthur_conversas").select("excluir_apos").eq("id",c.id).maybeSingle().then(({data:row,error:readError})=>{
                if(!readError && row && !row.excluir_apos)
                  setConversations(old=>old.map(x=>x.id===c.id?{...x,excluir_apos:null}:x));
              });
            }
            retry.current[c.id]=performance.now()+1000;
            if(error) callbacks.current.warn("Não consegui confirmar a exclusão agora. A limpeza no servidor tentará novamente.");
          }
        }).finally(()=>inFlight.current.delete(c.id));
      }
    };
    tick(); const timer=setInterval(tick,100); return ()=>{active=false;clearInterval(timer);};
  },[ready,conversations,setConversations]);
  useEffect(()=>{
    if(!target) return;
    const key=e=>{if(e.key==="Escape" && !working) setTarget(null);};
    window.addEventListener("keydown",key); return ()=>window.removeEventListener("keydown",key);
  },[target,working]);
  return {pin,archive,askDelete:c=>{if(ready)setTarget(c);else warn("Aplique a migração de organização de chats no Supabase.");},
    dialog:target && <div className="org-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!working)setTarget(null);}}>
      <section className="org-dialog" role="alertdialog" aria-modal="true" aria-labelledby="org-title" aria-describedby="org-description">
        <strong id="org-title">Excluir este chat?</strong>
        <p id="org-description">“{target.titulo || "Nova conversa"}” e suas mensagens serão excluídos do banco. Você terá 10 segundos para desfazer.</p>
        <div className="org-dialog-actions">
          <button type="button" autoFocus onClick={()=>setTarget(null)} disabled={working}>Cancelar</button>
          <button type="button" className="org-danger" onClick={schedule} disabled={working}>{working?"Aguarde…":"Sim, quero excluir"}</button>
        </div>
      </section>
    </div>,
    notices:pending.length>0 && <div className="org-notices" role="status">
      {pending.map(c=>{
        const deadline=deadlines.current[keyFor(c)];
        const seconds=deadline===undefined ? null : Math.min(10,Math.max(0,Math.ceil((deadline-now)/1000)));
        return <div key={c.id}><span>{seconds===null ? "Preparando contagem…" : seconds>0 ? `Chat será excluído em ${seconds}s` : "Excluindo chat…"}</span>
          {(seconds===null || seconds>0) && <button type="button" onClick={()=>undo(c.id)}>Desfazer</button>}</div>;
      })}
    </div>
  };
}

export function ChatActions({chat, org, disabled}) {
  return <div className="org-actions">
    <button type="button" disabled={disabled} title={chat.fixado_em?"Desafixar chat":"Fixar chat"} aria-label={chat.fixado_em?"Desafixar chat":"Fixar chat"} onClick={()=>org.pin(chat)}>{chat.fixado_em?"★":"☆"}</button>
    <button type="button" disabled={disabled} title={chat.arquivado_em?"Desarquivar chat":"Arquivar chat"} aria-label={chat.arquivado_em?"Desarquivar chat":"Arquivar chat"} onClick={()=>org.archive(chat)}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true"><path d="M3 4h18v5H3zM5 9v11h14V9m-10 4h6"/></svg>
    </button>
    <button type="button" className="org-trash" disabled={disabled} title="Excluir chat" aria-label="Excluir chat" onClick={()=>org.askDelete(chat)}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg>
    </button>
  </div>;
}

export function ChatOrganizationStyles() {
  return <style jsx global>{`
    .org-actions{display:flex;align-items:center;gap:1px;flex:none}
    .org-actions button,.org-dialog-actions button,.org-notices button{font:inherit;cursor:pointer}
    .org-actions button{display:grid;place-items:center;background:transparent;border:0;color:inherit;opacity:.72;border-radius:6px;width:23px;height:28px;padding:2px}
    .org-actions button:hover{opacity:1;background:#8882}
    .org-actions button:disabled{opacity:.35;cursor:wait}
    .org-actions .org-trash:hover{color:#ef4444;background:#ef444418}
    .org-backdrop{position:fixed;inset:0;z-index:10000;background:#0007;display:grid;place-items:center;padding:16px}
    .org-dialog{width:min(100%,390px);box-sizing:border-box;background:var(--org-bg,#202127);color:#f5f5f5;border:1px solid #8885;border-radius:16px;padding:20px;box-shadow:0 12px 45px #0005}
    html[data-theme="light"] .org-dialog{background:#fff;color:#24252b}
    .org-dialog p{font-size:14px;line-height:1.5;overflow-wrap:anywhere}
    .org-dialog-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
    .org-dialog-actions button,.org-notices button{border:1px solid #8886;border-radius:9px;padding:8px 12px;background:transparent;color:inherit}
    .org-dialog-actions .org-danger{background:#dc2626;color:white;border-color:#dc2626}
    .org-notices{position:fixed;z-index:9999;bottom:max(20px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);width:min(92vw,390px);display:grid;gap:6px}
    .org-notices>div{display:flex;justify-content:space-between;align-items:center;gap:10px;background:#24252b;color:white;border:1px solid #666;border-radius:12px;padding:10px 14px;box-shadow:0 4px 18px #0004;font-size:14px}
    .org-section-toggle{background:transparent;color:inherit;text-align:left;border:0;padding:10px 9px;font:inherit;font-size:13px;cursor:pointer}
  `}</style>;
}

