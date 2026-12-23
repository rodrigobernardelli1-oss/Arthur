"use client";
import { useEffect, useRef, useState } from "react";

export default function ChatFind({containerRef, revision, renderCount, onClose}) {
  const [query,setQuery]=useState(""), [index,setIndex]=useState(0), [count,setCount]=useState(0);
  const [rects,setRects]=useState([]);
  const input=useRef(null), ranges=useRef([]), active=useRef(0);
  useEffect(()=>{input.current?.focus();},[]);
  function reveal(i) {
    const el=containerRef.current, range=ranges.current[i];
    if(!el || !range) return;
    const r=range.getBoundingClientRect(), bounds=el.getBoundingClientRect();
    if(r.top<bounds.top+12 || r.bottom>bounds.bottom-12)
      el.scrollTop+=r.top-bounds.top-bounds.height/2;
  }
  function paint() {
    const list=ranges.current, selected=list[active.current];
    if(typeof CSS!=="undefined" && CSS.highlights && typeof Highlight!=="undefined") {
      CSS.highlights.set("arthur-find",new Highlight(...list));
      CSS.highlights.set("arthur-find-active",new Highlight(...(selected?[selected]:[])));
    } else {
      const bounds=containerRef.current?.getBoundingClientRect();
      if(!bounds){setRects([]);return;}
      setRects(list.flatMap((r,i)=>Array.from(r.getClientRects()).filter(b=>b.bottom>bounds.top && b.top<bounds.bottom).map(b=>({
        left:b.left,top:Math.max(b.top,bounds.top),width:b.width,height:Math.min(b.bottom,bounds.bottom)-Math.max(b.top,bounds.top),active:i===active.current
      }))));
    }
  }
  useEffect(()=>{
    const root=containerRef.current, found=[];
    if(root && query.trim()) {
      const needle=query.trim().toLocaleLowerCase("pt-BR");
      for(const el of root.querySelectorAll(".chat-find-content")) {
        const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
        const nodes=[]; let node, text="";
        while((node=walker.nextNode())) {nodes.push({node,start:text.length});text+=node.textContent;}
        const lower=text.toLocaleLowerCase("pt-BR");
        let at=0;
        while((at=lower.indexOf(needle,at))!==-1) {
          const end=at+needle.length;
          const first=nodes.find(n=>n.start+n.node.length>at);
          const last=nodes.find(n=>n.start+n.node.length>=end);
          if(first && last) {
            const range=document.createRange();
            range.setStart(first.node,at-first.start);range.setEnd(last.node,end-last.start);found.push(range);
          }
          at=end;
        }
      }
    }
    ranges.current=found.reverse();active.current=0;setIndex(0);setCount(found.length);
    paint();reveal(0);
    const repaint=()=>{if(typeof CSS==="undefined" || !CSS.highlights) paint();};
    root?.addEventListener("scroll",repaint,{passive:true});window.addEventListener("resize",repaint);
    return ()=>{
      root?.removeEventListener("scroll",repaint);window.removeEventListener("resize",repaint);
      if(typeof CSS!=="undefined" && CSS.highlights){CSS.highlights.delete("arthur-find");CSS.highlights.delete("arthur-find-active");}
    };
  // Reindex when the conversation content changes.
  },[query,revision,renderCount,containerRef]);
  function move(delta) {
    const n=ranges.current.length;if(!n)return;
    const next=(active.current+delta+n)%n;active.current=next;setIndex(next);paint();reveal(next);
  }
  return <div className="chat-find-bar" role="search" aria-label="Buscar nesta conversa">
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>
    <input ref={input} placeholder="Buscar nesta conversa" value={query} onChange={e=>setQuery(e.target.value)}
      onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();onClose();}else if(e.key==="Enter"){e.preventDefault();move(e.shiftKey?-1:1);}}}/>
    <span className="chat-find-count" aria-live="polite">{count?index+1+" de "+count:query.trim()?"0 de 0":""}</span>
    <button type="button" aria-label="Resultado mais recente" disabled={!count} onClick={()=>move(-1)}>⌄</button>
    <button type="button" aria-label="Resultado anterior" disabled={!count} onClick={()=>move(1)}>⌃</button>
    <button type="button" aria-label="Fechar busca" onClick={onClose}>×</button>
    {rects.map((r,i)=><span key={i} aria-hidden="true" style={{position:"fixed",pointerEvents:"none",zIndex:1000,left:r.left,top:r.top,width:r.width,height:r.height,background:r.active?"#2583e680":"#69b8ff55",borderRadius:2}}/>)}
    <style jsx global>{`
      ::highlight(arthur-find){background:#9ed2ff;color:#142d48}
      ::highlight(arthur-find-active){background:#409cff;color:#10243a}
      .chat-find-bar{display:flex;align-items:center;gap:8px;margin:8px 12px;padding:6px 10px;border:1px solid #8885;border-radius:12px;color:#8f99a9;background:var(--find-bg,transparent);flex-shrink:0}
      .chat-find-bar input{min-width:0;flex:1;background:transparent;color:inherit;border:0;outline:none;font:inherit}
      .chat-find-bar button{border:0;background:transparent;color:inherit;font-size:20px;cursor:pointer;padding:2px 5px}
      .chat-find-bar button:disabled{opacity:.35;cursor:default}
      .chat-find-count{font-size:12px;white-space:nowrap}
    `}</style>
  </div>;
}