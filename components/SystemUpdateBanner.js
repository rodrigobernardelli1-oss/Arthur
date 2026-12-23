"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {useSystemUpdates} from "../lib/use-system-updates";

export default function SystemUpdateBanner() {
  const {items,canManage}=useSystemUpdates();
  const [index,setIndex]=useState(0), [paused,setPaused]=useState(false);
  useEffect(()=>{
    if(paused || items.length<2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const timer=setInterval(()=>setIndex(i=>(i+1)%items.length),10000);
    return ()=>clearInterval(timer);
  },[paused,items.length]);
  const current=index%Math.max(items.length,1), item=items[current];
  if(!item&&!canManage)return null;
  return <aside className="system-banner" aria-label="Atualizações do sistema"
    onMouseEnter={()=>setPaused(true)} onMouseLeave={()=>setPaused(false)}
    onFocus={()=>setPaused(true)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setPaused(false);}}>
    {item&&<Link className="system-banner-link" href={"/atualizacoes/"+encodeURIComponent(item.slug)}>
      <span className="system-banner-label">Atualização do sistema</span>
      <span className="system-banner-new"><i aria-hidden="true"/> Nova atualização</span>
      <span className="system-banner-image" key={item.slug}>{item.image&&<img src={item.image} alt=""/>}</span>
      <strong>{item.subtitle||item.title}</strong>
    </Link>}
    {items.length>1&&<div className="system-banner-dots" aria-label="Escolher atualização">
      {items.map((u,i)=><button key={u.slug} type="button" aria-label={"Mostrar "+u.title} aria-current={i===current?"true":undefined} onClick={()=>setIndex(i)}/>)}
    </div>}
    {canManage&&<Link className="banner-manage-link" href="/atualizacoes/gerenciar">Gerenciar banners</Link>}
    <style jsx global>{`
      .system-banner{display:none}
      @media(min-width:761px){
        .system-banner{display:block;margin:20px 3px 54px;min-width:0}
        .system-banner-link{display:flex;flex-direction:column;gap:7px;padding:9px;border:1px solid var(--border);border-radius:14px;background:var(--panel-soft);overflow:hidden;color:var(--text)}
        .menu .system-banner-link{display:flex;margin:0;padding:9px;color:var(--text)}
        .system-banner-link:hover{border-color:#568fe0}
        .system-banner-label{font-size:9px;letter-spacing:.075em;text-transform:uppercase;color:var(--muted);font-weight:650}
        .system-banner-image{display:block;overflow:hidden;border-radius:9px;background:#102447;aspect-ratio:3/2;animation:banner-enter .35s ease-out}
        .system-banner-image img{display:block;width:100%;height:100%;object-fit:cover}
        .system-banner-new{display:flex;align-items:center;gap:6px;font-size:10px;color:var(--muted)}
        .system-banner-new i{width:7px;height:7px;border-radius:50%;background:#35c878;box-shadow:0 0 0 3px #35c87822}
        .system-banner-link strong{font-size:12px;line-height:1.35;font-weight:600}
        .system-banner-dots{display:flex;justify-content:center;gap:6px;margin-top:5px}
        .menu .system-banner-dots button{width:8px;height:8px;border:0;padding:0;margin:3px;border-radius:50%;background:#8993a555}
        .menu .system-banner-dots button[aria-current=true]{background:#508ce8}
        .menu .banner-manage-link{font-size:11px;color:var(--muted);padding:6px 8px;margin:3px 0}
        .sidebar-collapsed .system-banner{display:none}
      }
      @keyframes banner-enter{from{opacity:.5;transform:translateX(8px)}to{opacity:1;transform:translateX(0)}}
      @media(prefers-reduced-motion:reduce){.system-banner-image{animation:none}}
    `}</style>
  </aside>;
}
