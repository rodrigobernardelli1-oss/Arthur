"use client";
import {Component,useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {createPortal} from "react-dom";

function literalPattern(value) {
  const special=".*+?^$"+"{}()|[]\\";
  return Array.from(value,c=>special.includes(c)?"\\"+c:c).join("");
}
function matches(text,term) {
  if(!term)return [];
  return String(text||"").matchAll(new RegExp(literalPattern(term),"giu"));
}
class FindBoundary extends Component {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){
    return this.state.failed ? <div className="chat-find-bar" role="status">
      Não foi possível abrir a busca. <button type="button" onClick={this.props.onClose}>Fechar</button>
    </div> : this.props.children;
  }
}
function FindPanel({containerRef,messages,renderStart,renderEnd,onTarget,onClose}) {
  const [query,setQuery]=useState(""),[term,setTerm]=useState(""),[selected,setSelected]=useState(0);
  const [rects,setRects]=useState([]);
  const input=useRef(null);
  useEffect(()=>{input.current?.focus();},[]);
  useEffect(()=>{const t=setTimeout(()=>{setTerm(query.trim());setSelected(0);},180);return ()=>clearTimeout(t);},[query]);
  const results=useMemo(()=>{
    const entries=[];let total=0;
    if(term) for(let i=0;i<messages.length;i++){
      let count=0;for(const unused of matches(messages[i]?.content,term))count++;
      if(count){entries.push({index:i,count,start:total});total+=count;}
    }
    return {entries,total};
  },[messages,term]);
  const ordinal=results.total?Math.min(selected,results.total-1):0;
  // A ocorrência zero é a mais recente.
  const forward=results.total-1-ordinal;
  const entry=results.entries.find(e=>forward>=e.start && forward<e.start+e.count);
  const target=entry?.index ?? null;
  const occurrence=entry ? forward-entry.start : 0;
  useEffect(()=>{onTarget(target);},[target,onTarget]);
  useLayoutEffect(()=>{
    const root=containerRef.current;
    if(!root || !term || target===null || target<renderStart || target>=renderEnd){
      setRects(old=>old.length?[]:old);return;
    }
    let all, current, native=false, frame=0, disposed=false;
    const ranges=[];
    try {
      for(const el of root.querySelectorAll(".message-entry[data-message-index] .chat-find-content")){
        const messageIndex=Number(el.closest("[data-message-index]")?.dataset.messageIndex);
        const walker=document.createTreeWalker(el,4);
        const nodes=[];let node,text="";
        while((node=walker.nextNode())){nodes.push({node,start:text.length});text+=node.textContent||"";}
        let n=0;
        for(const match of matches(text,term)){
          const start=match.index,end=start+match[0].length;
          const first=nodes.find(x=>x.start+x.node.length>start);
          const last=nodes.find(x=>x.start+x.node.length>=end);
          if(first && last){
            try {
              const range=document.createRange();
              range.setStart(first.node,start-first.start);range.setEnd(last.node,end-last.start);
              if(messageIndex===target && n===occurrence)current=range;
              if(ranges.length<2500)ranges.push(range);
            } catch {}
          }
          n++;
          if(n>=2500 && messageIndex!==target)break;
        }
      }
      if(window.CSS?.highlights && typeof window.Highlight==="function"){
        try {
          all=new window.Highlight();for(const r of ranges)all.add(r);
          const active=new window.Highlight();if(current)active.add(current);
          window.CSS.highlights.set("arthur-find",all);
          window.CSS.highlights.set("arthur-find-active",active);native=true;
        } catch {
          window.CSS.highlights.delete("arthur-find");window.CSS.highlights.delete("arthur-find-active");
        }
      }
      if(current){
        const r=current.getBoundingClientRect(),b=root.getBoundingClientRect();
        if(r.top<b.top+10 || r.bottom>b.bottom-10)root.scrollTop+=r.top-b.top-b.height/2;
      } else {
        const el=root.querySelector('[data-message-index="'+target+'"]');
        if(el){const r=el.getBoundingClientRect(),b=root.getBoundingClientRect();root.scrollTop+=r.top-b.top-20;}
      }
    } catch {}
    function repaint(){
      if(native || disposed || frame)return;
      frame=requestAnimationFrame(()=>{
        frame=0;if(disposed)return;
        const b=root.getBoundingClientRect(), next=[];
        try {
          for(const r of ranges)for(const rect of r.getClientRects()){
            if(rect.bottom>b.top && rect.top<b.bottom)next.push({left:rect.left,top:Math.max(b.top,rect.top),width:rect.width,height:Math.min(b.bottom,rect.bottom)-Math.max(b.top,rect.top),active:r===current});
          }
        } catch {}
        setRects(next);
      });
    }
    if(!native)repaint();else setRects(old=>old.length?[]:old);
    root.addEventListener("scroll",repaint,{passive:true});window.addEventListener("resize",repaint);
    return ()=>{
      disposed=true;if(frame)cancelAnimationFrame(frame);
      root.removeEventListener("scroll",repaint);window.removeEventListener("resize",repaint);
      try{window.CSS?.highlights?.delete("arthur-find");window.CSS?.highlights?.delete("arthur-find-active");}catch{}
    };
  },[containerRef,messages,term,target,occurrence,renderStart,renderEnd]);
  useEffect(()=>()=>{try{window.CSS?.highlights?.delete("arthur-find");window.CSS?.highlights?.delete("arthur-find-active");}catch{}},[]);
  function move(delta){if(results.total)setSelected(i=>(i+delta+results.total)%results.total);}
  return <div className="chat-find-bar" role="search" aria-label="Buscar nesta conversa">
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>
    <input ref={input} placeholder="Buscar nesta conversa" value={query} onChange={e=>setQuery(e.target.value)}
      onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();onClose();}else if(e.key==="Enter"){e.preventDefault();move(e.shiftKey?-1:1);}}}/>
    <span className="chat-find-count" aria-live="polite">{results.total?ordinal+1+" de "+results.total:term?"0 de 0":""}</span>
    <button type="button" aria-label="Resultado mais recente" disabled={!results.total} onClick={()=>move(-1)}>⌄</button>
    <button type="button" aria-label="Resultado anterior" disabled={!results.total} onClick={()=>move(1)}>⌃</button>
    <button type="button" aria-label="Fechar busca" onClick={onClose}>×</button>
    {rects.length>0 && typeof document!=="undefined" && createPortal(<>{rects.map((r,i)=><span key={i} aria-hidden="true" style={{position:"fixed",pointerEvents:"none",zIndex:1000,left:r.left,top:r.top,width:r.width,height:r.height,background:r.active?"#2583e680":"#69b8ff55",borderRadius:2}}/>)}</>,document.body)}
    <style jsx global>{`
      ::highlight(arthur-find){background:#9ed2ff;color:#142d48}
      ::highlight(arthur-find-active){background:#409cff;color:#10243a}
      .chat-find-bar{display:flex;align-items:center;gap:8px;margin:8px 12px;padding:6px 10px;border:1px solid #8885;border-radius:12px;color:#8f99a9;flex-shrink:0}
      .chat-find-bar input{min-width:0;flex:1;background:transparent;color:inherit;border:0;outline:none;font:inherit}
      .chat-find-bar button{border:0;background:transparent;color:inherit;font-size:20px;cursor:pointer;padding:2px 5px}
      .chat-find-bar button:disabled{opacity:.35;cursor:default}
      .chat-find-count{font-size:12px;white-space:nowrap}
    `}</style>
  </div>;
}
export default function ChatFind(props){
  return <FindBoundary onClose={props.onClose}><FindPanel {...props}/></FindBoundary>;
}