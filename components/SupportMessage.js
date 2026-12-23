"use client";
import {useEffect,useRef,useState} from "react";
import SupportAttachments from "./SupportAttachments";

export default function SupportMessage({message:m,mine,favorite,quoted,onReply,onFavorite,onDownload,getPreview,children}){
 const [menu,setMenu]=useState(false),[offset,setOffset]=useState(0);
 const gesture=useRef(null),timer=useRef(null),root=useRef(null);
 const clear=()=>{if(timer.current)clearTimeout(timer.current);timer.current=null;};
 useEffect(()=>()=>clear(),[]);
 useEffect(()=>{
  if(!menu)return;
  const outside=e=>{if(!root.current?.contains(e.target))setMenu(false);};
  const key=e=>{if(e.key==="Escape")setMenu(false);};
  document.addEventListener("pointerdown",outside);document.addEventListener("keydown",key);
  return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",key);};
 },[menu]);
 function down(e){
  if(e.pointerType!=="touch"||e.target.closest("button,a"))return;
  clear();gesture.current={x:e.clientX,y:e.clientY,swipe:false};
  timer.current=setTimeout(()=>{if(gesture.current&&!gesture.current.swipe){setMenu(true);gesture.current.held=true;}},500);
 }
 function move(e){
  const g=gesture.current;if(!g)return;
  const dx=e.clientX-g.x,dy=e.clientY-g.y;
  if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){clear();gesture.current=null;setOffset(0);return;}
  if(Math.abs(dx)>12){clear();g.swipe=true;setOffset(Math.max(-64,Math.min(64,dx)));if(!e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.setPointerCapture(e.pointerId);}
 }
 function up(e,cancel=false){
  const g=gesture.current;clear();gesture.current=null;setOffset(0);
  if(!cancel&&g?.swipe&&Math.abs(e.clientX-g.x)>=45){setMenu(false);onReply(m);}
 }
 async function copy(){
  try{await navigator.clipboard.writeText(m.texto||"");setMenu(false);}catch{setMenu(false);window.alert("Não foi possível copiar a mensagem.");}
 }
 return <article ref={root} className={"support-message "+(mine?"mine ":"")+(menu?"menu-open":"")}
  onPointerDown={down} onPointerMove={move} onPointerUp={e=>up(e)} onPointerCancel={e=>up(e,true)}
  onContextMenu={e=>{e.preventDefault();clear();setMenu(true);}}>
  <div className="support-bubble-content" style={{transform:offset?"translateX("+offset+"px)":undefined}}>
   {m.tipo==="melhoria"&&<b>🛠 Pedido de melhoria · {m.situacao}</b>}
   {quoted&&<button type="button" className="support-quote" onClick={()=>document.getElementById("support-msg-"+quoted.id)?.scrollIntoView({block:"nearest",behavior:"smooth"})}>{quoted.texto||"📎 Anexo"}</button>}
   <div id={"support-msg-"+m.id} className="support-message-text">{m.texto}</div>
   <SupportAttachments files={m.arquivos||[]} getUrl={getPreview} onDownload={onDownload}/>
   {children}
   <small>{favorite&&<span title="Favorita">★ </span>}{new Date(m.criado_em).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})} {mine&&<span style={{color:m.visto_em?"#54aaff":"inherit"}} title={m.visto_em?"Visualizada":m.entregue_em?"Entregue":"Enviada"}>{m.entregue_em?" ✓✓":" ✓"}</span>}</small>
  </div>
  <button type="button" className="support-more" aria-label="Opções da mensagem" aria-expanded={menu} onClick={()=>setMenu(v=>!v)}>⋯</button>
  {menu&&<div className="support-message-menu" role="menu">
   <button role="menuitem" onClick={()=>{setMenu(false);onReply(m);}}>↩ Responder</button>
   <button role="menuitem" onClick={()=>{setMenu(false);onFavorite(m.id,!favorite);}}>{favorite?"☆ Remover favorito":"★ Favoritar"}</button>
   {m.texto&&<button role="menuitem" onClick={()=>void copy()}>▣ Copiar</button>}
  </div>}
 </article>;
}

