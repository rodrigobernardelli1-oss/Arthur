"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {removePushOnLogout} from "../lib/push-client";

export default function AccountMenu(){
 const [open,setOpen]=useState(false),[email,setEmail]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const root=useRef(null);
 useEffect(()=>{supabase.auth.getUser().then(({data})=>setEmail(data.user?.email||"")).catch(()=>{});},[]);
 useEffect(()=>{
  if(!open)return;
  const click=e=>{if(!root.current?.contains(e.target))setOpen(false);};
  const key=e=>{if(e.key==="Escape")setOpen(false);};
  document.addEventListener("pointerdown",click);document.addEventListener("keydown",key);
  return()=>{document.removeEventListener("pointerdown",click);document.removeEventListener("keydown",key);};
 },[open]);
 async function logout(){
  setBusy(true);setError("");
  try{
   try{await removePushOnLogout();}catch{}
   const {error:e}=await supabase.auth.signOut();if(e)throw e;
   window.location.assign("/login");
  }catch{setError("Não foi possível sair. Tente novamente.");setBusy(false);}
 }
 return <div className="account-corner" ref={root}>
  {open&&<div className="account-popover"><strong>Conta Arthur</strong><small>{email||"Sessão atual"}</small>
   <a href="/configuracoes">⚙ Configurações da conta</a>
   <button type="button" disabled={busy} onClick={()=>void logout()}>{busy?"Saindo…":"↪ Sair da conta"}</button>
   {error&&<small role="alert">{error}</small>}
  </div>}
  <button type="button" className="account-trigger" aria-label="Menu da conta" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>
   <span aria-hidden="true">◉</span> Conta <span aria-hidden="true">⌃</span>
  </button>
  <style jsx>{`
   .account-corner{position:fixed;left:12px;bottom:max(10px,env(safe-area-inset-bottom));z-index:75;color:#f2f3f5;font-size:13px}
   .account-trigger,.account-popover button{border:1px solid #51545e;background:#262932;color:inherit;border-radius:10px;padding:8px 11px;cursor:pointer;font:inherit}
   .account-popover{position:absolute;left:0;bottom:calc(100% + 7px);min-width:210px;max-width:calc(100vw - 28px);padding:12px;background:#242730;border:1px solid #50535d;border-radius:12px;box-shadow:0 8px 28px #0005;display:grid;gap:8px}
   .account-popover a{color:inherit;padding:6px 2px}.account-popover small{color:#c1c3cc;overflow-wrap:anywhere}.account-popover button{text-align:left}
   @media(max-width:760px){.account-corner{left:8px}.account-trigger{padding:6px 8px;font-size:11px}}
  `}</style>
 </div>;
}
