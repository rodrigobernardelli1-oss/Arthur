"use client";
import {readBackupSearch} from "../lib/backup-search-client";
import BackupSearchPanel from "./BackupSearchPanel";
import {useEffect,useState,useRef} from "react";
import {supabase as db} from "../lib/supabase";
import {AREAS} from "../lib/pre-lancamentos";
import {messageStamp} from "../lib/chat-tempos";
import {BUSCA_PASTA,FONTES_BUSCA,SETORES,allChats,scanMessages,scanSource,firstOfDay,copyConversation,normalizeSearch} from "../lib/busca-arthur";

const fixed=AREAS.map(([,n])=>n).concat(["📥 Pré-lançamento"]);
const input={width:"100%",padding:"9px 10px",border:"1px solid #7776",borderRadius:8,background:"transparent",color:"inherit",font:"inherit"};
const btn={padding:"8px 12px",border:"1px solid #7776",borderRadius:8,background:"transparent",color:"inherit",cursor:"pointer"};
const primary={...btn,background:"#2563eb",color:"#fff",borderColor:"#2563eb"};
const scopes=[["geral","Varredura geral"],["modulos","Módulos"],["chats","Chats"],["banco","Banco de dados"],["backups","Backups"]];
const stamp=v=>messageStamp(v)?messageStamp(v).day+" · "+messageStamp(v).time:"Data original indisponível";
const asText=v=>typeof v==="object"?JSON.stringify(v,null,2):String(v??"");
function excerpt(value,term,n=350){
 const text=asText(value),word=normalizeSearch(term).trim().split(/\s+/)[0];
 const i=word?normalizeSearch(text).indexOf(word):-1,start=i>n/2?Math.max(0,i-Math.floor(n/3)):0;
 return (start?"… ":"")+text.slice(start,start+n)+(text.length>start+n?" …":"");
}
function FullText({value,term}){
 const text=asText(value);
 return <><div style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{excerpt(text,term)}</div>
 {text.length>350&&<details><summary>Ver conteúdo completo</summary><div style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{text}</div></details>}</>;
}
const chatUrl=(chat,msg)=>"/agente?conversa="+encodeURIComponent(chat)+(msg!=null?"&mensagem="+encodeURIComponent(msg):"");
function dateInSP(value){
 const d=new Date(value);
 const parts=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d).map(p=>[p.type,p.value]));
 return parts.year+"-"+parts.month+"-"+parts.day;
}
export default function BuscarArthur(){
 const [scope,setScope]=useState("geral"),[folder,setFolder]=useState(""),[chat,setChat]=useState(""),[sector,setSector]=useState(""),[source,setSource]=useState("");
 const [term,setTerm]=useState(""),[date,setDate]=useState(""),[time,setTime]=useState(""),[chats,setChats]=useState([]),[folders,setFolders]=useState(fixed);
 const [results,setResults]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[uid,setUid]=useState(""),[offset,setOffset]=useState(0);
 const [progress,setProgress]=useState({}), controller=useRef(null);
 useEffect(()=>()=>controller.current?.abort(),[]);
 const [copy,setCopy]=useState(null),[title,setTitle]=useState(""),[dest,setDest]=useState(""),[newFolder,setNewFolder]=useState(""),[creating,setCreating]=useState(false);
 useEffect(()=>{let live=true;(async()=>{
  const {data,error:e}=await db.auth.getUser();if(e||!data?.user)throw new Error("Entre novamente no Arthur.");
  const list=await allChats(db,data.user.id);
  const {data:mods,error:me}=await db.from("arthur_modulos").select("nome,icone").order("nome");
  if(!live)return;setUid(data.user.id);setChats(list);
  setFolders([...new Set([...fixed,...(me?[]:mods||[]).map(m=>(m.icone||"📁")+" "+m.nome),...list.map(c=>c.pasta).filter(Boolean)])]);
 })().catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[]);
 function reset(){setResults(null);setOffset(0);setError("");setCopy(null);}
 function changeScope(v){setScope(v);setFolder("");setChat("");setSector("");setSource("");reset();}
 async function run(e){
  e?.preventDefault();if(busy||!uid||scope==="backups")return;
  if(time&&!date){setError("Selecione a data para pesquisar por horário.");return;}
  if(!term.trim()&&!date){setError("Informe uma palavra ou uma data.");return;}
  const ctrl=new AbortController();controller.current=ctrl;
  setBusy(true);setError("");setCopy(null);setResults(null);setOffset(0);setProgress({});
  const groups=[],issues=[];
  const tick=(key,n)=>setProgress(old=>({...old,[key]:n}));
  try{
   if(scope==="geral"||scope==="chats"){
    try{
     const found=await scanMessages(db,uid,{chat,folder,term,date,time,signal:ctrl.signal,progress:n=>tick("Chats",n)},chats);
     groups.push({id:"chats",name:"Conversas",rows:found.rows.map(r=>({...r,chat:chats.find(c=>c.id===r.conversa_id)})),scanned:found.scanned});
    }catch(err){if(ctrl.signal.aborted)throw err;issues.push("Conversas indisponíveis para consulta.");}
   }
   if(scope!=="chats"){
    let sources=FONTES_BUSCA.filter(s=>!source||s.id===source);
    if(scope==="modulos"&&sector){
     sources=sources.filter(s=>s.id===sector || (s.setor&&sector!=="financeiro") || s.id==="conhecimento" || (sector==="financeiro"&&["pagar","receber","movimentos","retiradas","saldo"].includes(s.id)));
    }
    // Três consultas simultâneas limitam a carga no Supabase.
    let next=0;
    const worker=async()=>{
     while(next<sources.length){
      if(ctrl.signal.aborted)throw new Error("Busca interrompida.");
      const src=sources[next++];
      try{
       tick(src.nome,0);
       const found=await scanSource(db,src,{term,date,time,setor:scope==="modulos"?sector:"",uid,signal:ctrl.signal,progress:n=>tick(src.nome,n)});
       if(found.skipped){issues.push(src.nome+" não possui "+(time?"horário consultável":"data consultável")+".");continue;}
       groups.push({id:src.id,name:src.nome,rows:found.rows,scanned:found.scanned});
      }catch(err){if(ctrl.signal.aborted)throw err;issues.push(src.nome+" indisponível para consulta.");}
     }
    };
    await Promise.all(Array.from({length:Math.min(3,sources.length)},worker));
   }
   if(ctrl.signal.aborted)throw new Error("Busca interrompida.");
   if(scope==="geral"){
    try{
     const rows=[];
     const {data}=await db.auth.getSession();
     const cov=await readBackupSearch({token:data.session?.access_token,term,date,signal:ctrl.signal,onRecord:r=>{if(rows.length<5000)rows.push(r);}});
     groups.push({id:"backups",name:"Backups",rows,scanned:cov?.examined||0});
     if(!cov?.complete||cov?.matched>rows.length)issues.push("Busca nos backups parcial. Refine a pesquisa.");
    }catch(err){if(ctrl.signal.aborted)throw err;issues.push("Backups indisponíveis para consulta.");}
   }
   const order=["chats",...FONTES_BUSCA.map(s=>s.id),"backups"];
   groups.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
   setResults({groups,issues,queryDate:date,term});
  }catch(err){setError(ctrl.signal.aborted?"Busca interrompida.":err.message||"Não foi possível pesquisar.");}
  finally{if(controller.current===ctrl)controller.current=null;setBusy(false);}
 }
 async function openDay(row,make){
  setError("");setBusy(true);
  try{
   const day=dateInSP(row.criado_em),first=await firstOfDay(db,uid,row.conversa_id,day);
   if(!first)throw new Error("Não encontrei a primeira mensagem do dia.");
   if(make){setCopy({chat:row.conversa_id,date:day});setTitle((row.chat?.titulo||"Continuação")+" · "+day);setDest(row.chat?.pasta||fixed[0]);setNewFolder("");}
   else window.location.href=chatUrl(row.conversa_id,first.id);
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 async function makeCopy(e){
  e.preventDefault();if(!copy||creating)return;setCreating(true);setError("");
  try{
   const id=await copyConversation(db,uid,{...copy,folder:dest==="nova"?"":dest,title,newFolder:dest==="nova"?newFolder:""});
   window.location.href=chatUrl(id);
  }catch(e){setError(e.message);}finally{setCreating(false);}
 }
 const label=(text,child)=><label style={{display:"grid",gap:5}}>{text}{child}</label>;
 return <div className="buscar-arthur" style={{display:"grid",gap:16,overflowY:"auto",padding:16,color:"inherit",flex:1,minHeight:0,alignContent:"start"}}>
  <div><strong style={{fontSize:20}}>🔎 Buscar no Arthur</strong><p style={{opacity:.75,margin:"5px 0"}}>Encontre mensagens e registros por palavra, data ou horário de Brasília.</p></div>
  <form onSubmit={run} style={{display:"grid",gap:12}}>
   <fieldset disabled={busy} style={{display:"contents"}}>
   {label("Varredura",<select style={input} value={scope} onChange={e=>changeScope(e.target.value)}>{scopes.map(([k,n])=><option key={k} value={k}>{n}</option>)}</select>)}
   {scope!=="backups"&&<>
   {scope==="chats"&&<>
    {label("Pasta",<select style={input} value={folder} onChange={e=>{setFolder(e.target.value);setChat("");reset();}}><option value="">Todas as pastas</option>{folders.map(f=><option key={f}>{f}</option>)}</select>)}
    {label("Conversa",<select style={input} value={chat} onChange={e=>{setChat(e.target.value);reset();}}><option value="">Todos os chats da seleção</option>{chats.filter(c=>!folder||c.pasta===folder).map(c=><option key={c.id} value={c.id}>{c.titulo} · {c.pasta}{c.arquivado_em?" · arquivado":""}</option>)}</select>)}
   </>}
   {scope==="modulos"&&label("Módulo",<select style={input} value={sector} onChange={e=>{setSector(e.target.value);reset();}}><option value="">Todos os módulos</option><option value="financeiro">💲 Financeiro</option>{SETORES.map(([k,n])=><option key={k} value={k}>{n}</option>)}</select>)}
   {scope==="banco"&&label("Fonte",<select style={input} value={source} onChange={e=>{setSource(e.target.value);reset();}}><option value="">Todas as fontes</option>{FONTES_BUSCA.map(s=><option key={s.id} value={s.id}>{s.nome}</option>)}</select>)}
   {label("Palavra ou trecho (opcional)",<input style={input} value={term} onChange={e=>{setTerm(e.target.value);reset();}} placeholder="Ex. Fabiana, GR Paper, OS 005349"/>)}
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:10}}>
    {label("Data (opcional)",<input type="date" style={input} value={date} onChange={e=>{setDate(e.target.value);if(!e.target.value)setTime("");reset();}}/>)}
    {label("Horário (opcional)",<input type="time" style={input} disabled={!date} value={time} onChange={e=>{setTime(e.target.value);reset();}}/>)}
   </div>
   <button style={primary} disabled={busy||!uid}>{busy?"Buscando…":"🔎 Buscar"}</button>
   </>}
   </fieldset>
  </form>
  {scope==="backups"&&<BackupSearchPanel />}
  {busy&&<div role="status"><p>Varrendo os registros disponíveis… {Object.values(progress).reduce((a,b)=>a+b,0)} registros examinados.</p><button style={btn} onClick={()=>controller.current?.abort()}>Interromper busca</button></div>}
  {error&&<p role="alert" style={{color:"#ef7777"}}>{error}</p>}
  {results&&<div style={{display:"grid",gap:12}}>
   <strong>Resultados</strong>
   <small style={{opacity:.75}}>{results.groups.length} fontes consultadas · {results.groups.reduce((n,g)=>n+g.scanned,0)} registros examinados · {results.groups.reduce((n,g)=>n+g.rows.length,0)} correspondências</small>
   {results.issues.map((v,i)=><small key={i} style={{opacity:.75}}>{v}</small>)}
   {results.groups.map(g=><section key={g.id} style={{border:"1px solid #7775",borderRadius:10,padding:12}}>
    <strong>{g.name}</strong>
    {!g.rows.length?<p>Nenhum resultado nesta fonte.</p>:g.rows.length<=offset?<p>Sem mais resultados nesta página.</p>:g.rows.slice(offset,offset+50).map((r,i)=><article key={r.id??i} style={{borderTop:"1px solid #7774",padding:"10px 0"}}>
      {g.id==="backups"?<><strong>{r.secao} · {r.data||r.backup}</strong><FullText value={r.dados} term={results.term}/></>:g.id==="chats"?<>
       <strong>{r.chat?.titulo||"Conversa"}</strong><div style={{opacity:.75,fontSize:12}}>{r.chat?.pasta} · {stamp(r.criado_em)}</div>
       <FullText value={r.conteudo} term={results.term}/>
       <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
        <a style={btn} href={chatUrl(r.conversa_id,r.id)}>Ir à mensagem</a>
        <button type="button" style={btn} disabled={busy||!messageStamp(r.criado_em)} onClick={()=>void openDay(r,false)}>Ir ao início do dia</button>
        <button type="button" style={btn} disabled={busy||!messageStamp(r.criado_em)} onClick={()=>void openDay(r,true)}>Criar chat a partir do dia</button>
       </div>
      </>:<>
       {Object.entries(r).filter(([k,v])=>k!=="id"&&v!==null&&v!==""&&(FONTES_BUSCA.find(s=>s.id===g.id)?.mostrar.includes(k)||FONTES_BUSCA.find(s=>s.id===g.id)?.campos.includes(k))).map(([k,v])=><div key={k} style={{overflowWrap:"anywhere",whiteSpace:"pre-wrap"}}><small style={{opacity:.7}}>{k.replaceAll("_"," ")} · </small><FullText value={v} term={results.term}/></div>)}
      </>}
    </article>)}
    {g.rows.length>50&&<small>{g.rows.length} correspondências nesta fonte.</small>}
   </section>)}
   <div style={{display:"flex",gap:8}}>{offset>0&&<button style={btn} disabled={busy} onClick={()=>setOffset(Math.max(0,offset-50))}>Anterior</button>}{results.groups.some(g=>g.rows.length>offset+50)&&<button style={btn} disabled={busy} onClick={()=>setOffset(offset+50)}>Próxima página</button>}</div>
  </div>}
  {copy&&<form onSubmit={makeCopy} style={{display:"grid",gap:10,border:"1px solid #7777",padding:14,borderRadius:12}}>
   <strong>Criar continuação</strong><p>Copiar as mensagens desde {copy.date.split("-").reverse().join("/")} até o fim. O chat original será preservado.</p>
   {label("Nome do novo chat",<input style={input} required maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/>)}
   {label("Pasta de destino",<select style={input} value={dest} onChange={e=>setDest(e.target.value)}>{folders.map(f=><option key={f}>{f}</option>)}<option value="nova">Criar nova pasta</option></select>)}
   {dest==="nova"&&label("Nome da nova pasta",<input style={input} required minLength={2} maxLength={40} value={newFolder} onChange={e=>setNewFolder(e.target.value)}/>)}
   <div><button style={primary} disabled={creating}>Criar chat</button> <button type="button" style={btn} onClick={()=>setCopy(null)}>Cancelar</button></div>
  </form>}
 </div>;
}

