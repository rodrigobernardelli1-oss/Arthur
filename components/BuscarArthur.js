"use client";
import {useEffect,useState} from "react";
import {supabase as db} from "../lib/supabase";
import {AREAS} from "../lib/pre-lancamentos";
import {messageStamp} from "../lib/chat-tempos";
import {BUSCA_PASTA,FONTES_BUSCA,SETORES,allChats,searchMessages,searchDays,searchSource,firstOfDay,copyConversation,safeTerm} from "../lib/busca-arthur";

const fixed=AREAS.map(([,n])=>n).concat(["📥 Pré-lançamento"]);
const input={width:"100%",padding:"9px 10px",border:"1px solid #7776",borderRadius:8,background:"transparent",color:"inherit",font:"inherit"};
const btn={padding:"8px 12px",border:"1px solid #7776",borderRadius:8,background:"transparent",color:"inherit",cursor:"pointer"};
const primary={...btn,background:"#2563eb",color:"#fff",borderColor:"#2563eb"};
const scopes=[["geral","Varredura geral"],["modulos","Módulos"],["chats","Chats"],["banco","Banco de dados"]];
const stamp=v=>messageStamp(v)?messageStamp(v).day+" · "+messageStamp(v).time:"Data original indisponível";
const excerpt=(s,n=350)=>String(s||"").slice(0,n);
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
 async function run(e,skip=0){
  e?.preventDefault();if(busy||!uid)return;
  if(time&&!date){setError("Selecione a data para pesquisar por horário.");return;}
  if(!term.trim()&&!date){setError("Informe uma palavra ou uma data.");return;}
  if(term.trim()&&!safeTerm(term)){setError("Informe uma palavra válida.");return;}
  setBusy(true);setError("");setCopy(null);
  try{
   const groups=[],issues=[];
   if(scope==="geral"||scope==="chats"){
    const allowed=chats.filter(c=>(!folder||c.pasta===folder)&&(!chat||c.id===chat));
    const found=!term.trim()&&date?await searchDays(db,uid,allowed,date,time,skip):await searchMessages(db,uid,{chat,folder,term,date,time,offset:skip},chats);
    groups.push({id:"chats",name:"Conversas",rows:found.rows.map(r=>({...r,chat:chats.find(c=>c.id===r.conversa_id)})),more:found.more});
   }
   if(scope!=="chats"){
    let sources=FONTES_BUSCA.filter(s=>!source||s.id===source);
    if(scope==="modulos"&&sector){
      sources=sources.filter(s=>s.id===sector || (s.setor&&sector!=="financeiro") || s.id==="conhecimento" || (sector==="financeiro"&&["pagar","receber","movimentos"].includes(s.id)));
    }
    await Promise.all(sources.map(async s=>{
     try{
      const found=await searchSource(db,s,{term,date,time,setor:scope==="modulos"?sector:"",offset:skip});
      if(found.skipped){issues.push(s.nome+" não possui "+(time?"horário consultável":"data consultável")+".");return;}
      groups.push({id:s.id,name:s.nome,rows:found.rows,more:found.more});
     }catch(err){issues.push(s.nome+" indisponível para consulta.");}
    }));
   }
   setResults({groups,issues,queryDate:date});setOffset(skip);
  }catch(err){setError(err.message||"Não foi possível pesquisar.");setResults(null);}finally{setBusy(false);}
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
   {label("Varredura",<select style={input} value={scope} onChange={e=>changeScope(e.target.value)}>{scopes.map(([k,n])=><option key={k} value={k}>{n}</option>)}</select>)}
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
  </form>
  {error&&<p role="alert" style={{color:"#ef7777"}}>{error}</p>}
  {results&&<div style={{display:"grid",gap:12}}>
   <strong>Resultados</strong>
   {results.issues.map((v,i)=><small key={i} style={{opacity:.75}}>{v}</small>)}
   {results.groups.map(g=><section key={g.id} style={{border:"1px solid #7775",borderRadius:10,padding:12}}>
    <strong>{g.name}</strong>
    {!g.rows.length?<p>Nenhum resultado nesta fonte.</p>:g.rows.map((r,i)=><article key={r.id??i} style={{borderTop:"1px solid #7774",padding:"10px 0"}}>
      {g.id==="chats"?<>
       <strong>{r.chat?.titulo||"Conversa"}</strong><div style={{opacity:.75,fontSize:12}}>{r.chat?.pasta} · {stamp(r.criado_em)}</div>
       <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{excerpt(r.conteudo)}</p>
       <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
        <a style={btn} href={chatUrl(r.conversa_id,r.id)}>Ir à mensagem</a>
        <button type="button" style={btn} disabled={busy||!messageStamp(r.criado_em)} onClick={()=>void openDay(r,false)}>Ir ao início do dia</button>
        <button type="button" style={btn} disabled={busy||!messageStamp(r.criado_em)} onClick={()=>void openDay(r,true)}>Criar chat a partir do dia</button>
       </div>
      </>:<>
       {Object.entries(r).filter(([k,v])=>k!=="id"&&v!==null&&v!==""&&FONTES_BUSCA.find(s=>s.id===g.id)?.mostrar.includes(k)).map(([k,v])=><div key={k} style={{overflowWrap:"anywhere",whiteSpace:"pre-wrap"}}><small style={{opacity:.7}}>{k.replaceAll("_"," ")} · </small>{excerpt(v,700)}</div>)}
      </>}
    </article>)}
    {g.more&&<small>Há mais resultados.</small>}
   </section>)}
   <div style={{display:"flex",gap:8}}>{offset>0&&<button style={btn} disabled={busy} onClick={()=>void run(null,Math.max(0,offset-50))}>Anterior</button>}{results.groups.some(g=>g.more)&&<button style={btn} disabled={busy} onClick={()=>void run(null,offset+50)}>Próxima página</button>}</div>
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
