"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
export default function ChatModelPicker({value,onChange,disabled,currentModel}){
 const [models,setModels]=useState([]),[open,setOpen]=useState(false),[error,setError]=useState("");
 const root=useRef(null);
 useEffect(()=>{
  let live=true;
  (async()=>{try{
   const {data}=await supabase.auth.getSession();if(!data.session)return;
   const r=await fetch("/api/modelos-chat",{headers:{Authorization:"Bearer "+data.session.access_token}});
   if(!r.ok)throw new Error("Não consegui carregar os modelos.");
   const j=await r.json();if(live)setModels(j.models||[]);
  }catch(e){if(live)setError(e.message);}})();
  return()=>{live=false;};
 },[]);
 useEffect(()=>{
  if(!open)return;
  const outside=e=>{if(!root.current?.contains(e.target))setOpen(false);};
  const key=e=>{if(e.key==="Escape")setOpen(false);};
  document.addEventListener("pointerdown",outside);document.addEventListener("keydown",key);
  return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",key);};
 },[open]);
 const selected=models.find(m=>m.id===value);
 return <div ref={root} className="model-picker">
  <button type="button" className="model-trigger" disabled={disabled} aria-expanded={open} aria-label="Selecionar inteligência" onClick={()=>setOpen(v=>!v)}>
   {selected?selected.label:currentModel||"Automático"} <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m4 6 4 4 4-4"/></svg>
  </button>
  {open&&<div className="model-menu" role="menu">
   <button type="button" role="menuitemradio" aria-checked={value==="auto"} onClick={()=>{onChange("auto");setOpen(false);}}><span>Automático<small>Escolha conforme a tarefa</small></span>{value==="auto"&&"✓"}</button>
   {models.map(m=><button type="button" role="menuitemradio" aria-checked={value===m.id} key={m.id} onClick={()=>{onChange(m.id);setOpen(false);}}><span>{m.label}<small>{m.model}</small></span>{value===m.id&&"✓"}</button>)}
   {error&&<small role="alert">{error}</small>}
  </div>}
  <style jsx>{'.model-picker{position:relative}.model-trigger,.model-menu button{border:0;background:transparent;color:inherit;font:inherit;cursor:pointer}.model-trigger{display:flex;align-items:center;gap:4px;font-size:12px;color:var(--muted,#9699a3);padding:6px}.model-menu{position:absolute;bottom:calc(100% + 9px);right:0;z-index:30;width:220px;max-width:75vw;padding:5px;border:1px solid #8885;border-radius:14px;background:var(--panel,#24262d);color:var(--text,#eee);box-shadow:0 8px 24px #0003}.model-menu button{display:flex;justify-content:space-between;align-items:center;width:100%;padding:9px;border-radius:9px;text-align:left;font-size:13px}.model-menu button:hover{background:#8882}.model-menu small{display:block;opacity:.65;font-size:11px;overflow-wrap:anywhere} :global(html[data-theme="light"]) .model-menu{background:#fff;color:#222}'} </style>
 </div>;
}

