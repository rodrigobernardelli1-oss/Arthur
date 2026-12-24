"use client";
import {COMMANDS,normalizeScan} from "../lib/slash-commands";
export function SlashPicker({query,index,onChoose,onHover}){
 const items=COMMANDS.filter(c=>normalizeScan(c.name).startsWith(normalizeScan(query)));
 if(!items.length)return null;
 return <div role="listbox" aria-label="Comandos disponíveis" style={{position:"absolute",bottom:"100%",left:0,right:0,zIndex:20,background:"var(--slash-bg, Canvas)",color:"CanvasText",border:"1px solid #8885",borderRadius:14,boxShadow:"0 8px 24px #0002",padding:6,maxHeight:250,overflowY:"auto"}}>
  {items.map((c,i)=><button type="button" role="option" aria-selected={i===index%items.length} key={c.name} onMouseEnter={()=>onHover(i)} onMouseDown={e=>e.preventDefault()} onClick={()=>onChoose(c.name)} style={{display:"flex",alignItems:"center",gap:10,width:"100%",textAlign:"left",padding:"9px 10px",border:0,borderRadius:9,background:i===index%items.length?"#3984f51c":"transparent",color:"inherit",cursor:"pointer"}}>
   <span style={{color:"#3984f5",fontWeight:650}}>/{c.name}</span><small style={{opacity:.75}}>{c.description}</small>
  </button>)}
 </div>;
}
export function CommandBadge({name,onRemove}){
 return <span style={{display:"inline-flex",alignItems:"center",gap:5,borderRadius:7,padding:"3px 8px",background:"#3984f51f",color:"#3984f5",fontWeight:650,fontSize:".92em"}}>/{name}{onRemove&&<button type="button" onClick={onRemove} aria-label="Remover comando" style={{border:0,color:"inherit",background:"transparent",cursor:"pointer",padding:0}}>×</button>}</span>;
}

