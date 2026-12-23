"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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

function MenuIcon({name}) {
  const paths={
    more:<><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></>,
    search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
    edit:<><path d="m14 5 5 5M4 20l4.5-1 12-12a2 2 0 0 0-3-3l-12 12L4 20z"/></>,
    pin:<><path d="m14 3 7 7-3 1-4 4-1 4-8-8 4-1 4-4 1-3zM9 15l-6 6"/></>,
    archive:<><path d="M3 4h18v5H3zM5 9v11h14V9M9 13h6"/></>,
    trash:<><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></>
  };
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export function ChatPinMark() {
  return <span className="org-pin-mark" aria-label="Chat fixado"><MenuIcon name="pin"/></span>;
}

export function ChatActions({chat, org, disabled, onRename, onSearch}) {
  const [open,setOpen]=useState(false), [position,setPosition]=useState({top:0,left:0});
  const trigger=useRef(null), menu=useRef(null), timer=useRef(null), latched=useRef(false);
  const menuId="chat-actions-"+chat.id;
  function clearTimer(){ if(timer.current) {clearTimeout(timer.current);timer.current=null;} }
  function close(){ clearTimer();latched.current=false;setOpen(false); }
  function show(focus=false) {
    clearTimer();
    const rect=trigger.current?.getBoundingClientRect();
    if(!rect || disabled) return;
    const width=190, height=220;
    setPosition({left:Math.max(8,Math.min(window.innerWidth-width-8,rect.right-width)),
      top:Math.max(8,Math.min(window.innerHeight-height-8,rect.bottom+4))});
    setOpen(true);
    if(focus) requestAnimationFrame(()=>menu.current?.querySelector("button")?.focus());
  }
  function leave() {
    clearTimer();
    if(!latched.current) timer.current=setTimeout(close,180);
  }
  useEffect(()=>()=>clearTimer(),[]);
  useEffect(()=>{
    if(!open) return;
    function outside(e) { if(!trigger.current?.contains(e.target) && !menu.current?.contains(e.target)) close(); }
    function key(e) { if(e.key==="Escape") {e.stopPropagation();close();trigger.current?.focus();} }
    function move(){close();}
    document.addEventListener("pointerdown",outside);
    document.addEventListener("focusin",outside);
    document.addEventListener("keydown",key);
    window.addEventListener("resize",move);
    window.addEventListener("scroll",move,true);
    return ()=>{
      document.removeEventListener("pointerdown",outside);
      document.removeEventListener("focusin",outside);
      document.removeEventListener("keydown",key);
      window.removeEventListener("resize",move);
      window.removeEventListener("scroll",move,true);
    };
  },[open]);
  function menuKeys(e) {
    if(!["ArrowDown","ArrowUp","Home","End"].includes(e.key)) return;
    e.preventDefault();
    const items=Array.from(menu.current?.querySelectorAll("button")||[]);
    const index=items.indexOf(document.activeElement);
    const next=e.key==="Home"?0:e.key==="End"?items.length-1:e.key==="ArrowDown"?(index+1)%items.length:(index-1+items.length)%items.length;
    items[next]?.focus();
  }
  const actions=[
    ["search","Buscar",()=>onSearch?.(chat)],
    ["edit","Renomear",()=>onRename?.(chat)],
    ["pin",chat.fixado_em?"Desafixar":"Fixar no topo",()=>org.pin(chat)],
    ["archive",chat.arquivado_em?"Desarquivar":"Arquivar",()=>org.archive(chat)],
    ["trash","Excluir",()=>org.askDelete(chat)]
  ];
  return <div className="org-actions">
    <button type="button" ref={trigger} className="org-menu-trigger" disabled={disabled}
      aria-label={"Opções do chat "+(chat.titulo||"Nova conversa")} aria-haspopup="menu" aria-expanded={open}
      aria-controls={open?menuId:undefined}
      onPointerEnter={e=>{if(e.pointerType==="mouse" && !open){clearTimer();timer.current=setTimeout(()=>show(),200);}else clearTimer();}}
      onPointerLeave={e=>{if(e.pointerType==="mouse")leave();}}
      onClick={e=>{if(latched.current){close();return;}latched.current=true;show(e.detail===0);}}
      onKeyDown={e=>{if(e.key==="ArrowDown"){e.preventDefault();latched.current=true;show(true);}}}>
      <MenuIcon name="more"/>
    </button>
    {open && typeof document!=="undefined" && createPortal(
      <div id={menuId} ref={menu} className="org-popup" role="menu" aria-label="Opções do chat"
        style={{top:position.top,left:position.left}} onKeyDown={menuKeys}
        onPointerEnter={e=>{if(e.pointerType==="mouse")clearTimer();}}
        onPointerLeave={e=>{if(e.pointerType==="mouse")leave();}}>
        {actions.map(([icon,label,action])=><button key={icon} type="button" role="menuitem"
          className={icon==="trash"?"org-popup-delete":""} onClick={()=>{close();action();}}>
          <MenuIcon name={icon}/><span>{label}</span>
        </button>)}
      </div>,document.body)}
  </div>;
}

export function ChatOrganizationStyles() {
  return <style jsx global>{`
    .org-actions{display:flex;align-items:center;flex:none}
    .org-menu-trigger{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:7px;background:transparent;color:#92959d;cursor:pointer;opacity:0;transition:opacity .15s,background .15s}
    .chat-row:hover .org-menu-trigger,.chat-row:focus-within .org-menu-trigger,.org-menu-trigger[aria-expanded="true"]{opacity:1}
    .org-menu-trigger:hover,.org-menu-trigger[aria-expanded="true"]{background:#8882;color:#b2b5bd}
    .org-menu-trigger:disabled{cursor:default;opacity:.3}
    .org-pin-mark{display:inline-flex;vertical-align:middle;color:#92959d;margin-right:5px}
    .org-pin-mark svg{width:12px;height:12px}
    .org-popup{position:fixed;z-index:10001;width:190px;box-sizing:border-box;padding:5px;border:1px solid #8884;border-radius:12px;background:#24252b;color:#e5e6e9;box-shadow:0 8px 26px #0004}
    .org-popup button{width:100%;display:flex;align-items:center;gap:10px;padding:8px 10px;border:0;border-radius:7px;background:transparent;color:inherit;font:inherit;font-size:13px;text-align:left;cursor:pointer}
    .org-popup button svg{color:#9b9da5;flex:none}
    .org-popup button:hover,.org-popup button:focus-visible{background:#8882;outline:none}
    .org-popup .org-popup-delete{color:#ef7777}
    .org-popup .org-popup-delete svg{color:inherit}
    html[data-theme="light"] .org-popup{background:#fff;color:#30323a;box-shadow:0 6px 24px #0002}
    html[data-theme="light"] .org-menu-trigger:hover{color:#555861}
    @media (hover:none){.org-menu-trigger{opacity:.8}}
    .org-dialog-actions button,.org-notices button{font:inherit;cursor:pointer}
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


