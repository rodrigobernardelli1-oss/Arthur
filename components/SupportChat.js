"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import SupportMessage from "./SupportMessage";
import SupportAttachments from "./SupportAttachments";
const stamp=d=>d?new Date(d).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}):"";
async function api(action,body={}){
 const {data}=await supabase.auth.getSession();
 if(!data.session)throw new Error("Entre novamente no Arthur.");
 const r=await fetch("/api/suporte",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+data.session.access_token},body:JSON.stringify({action,...body}),cache:"no-store"});
 const result=await r.json();if(!r.ok)throw new Error(result.error||"Falha no suporte.");return result;
}
export default function SupportChat(){
 const [open,setOpen]=useState(false),[staff,setStaff]=useState(false),[threads,setThreads]=useState([]),[thread,setThread]=useState(""),
 [messages,setMessages]=useState([]),[presence,setPresence]=useState(null),[text,setText]=useState(""),[files,setFiles]=useState([]),
 [kind,setKind]=useState("mensagem"),[busy,setBusy]=useState(false),[error,setError]=useState(""),[history,setHistory]=useState(null),
 [favorites,setFavorites]=useState([]),[reply,setReply]=useState(null),[onlyFavorites,setOnlyFavorites]=useState(false);
 const [unread,setUnread]=useState(0),[preview,setPreview]=useState(null);
 const lastNotice=useRef(null),previewTimer=useRef(null);
 const list=useRef(null),input=useRef(null),composer=useRef(null),typing=useRef(0),lastTyping=useRef(0),selected=useRef("");
 const reload=useCallback(async(id,visible=true)=>{
  if(!id)return;
  const r=await api("read",{thread:id,visible});
  if(selected.current!==id)return;
  setMessages(old=>JSON.stringify(old)===JSON.stringify(r.messages)?old:r.messages);
  setFavorites(old=>JSON.stringify(old)===JSON.stringify(r.favorites)?old:r.favorites||[]);
  setPresence(r.presence);
 },[]);
 useEffect(()=>{selected.current=thread;},[thread]);
 useEffect(()=>{
  let alive=true;
  api("open").then(r=>{if(!alive)return;setStaff(r.staff);setThreads(r.threads);
   const params=new URLSearchParams(window.location.search),requested=params.get("thread");
   if(params.get("suporte")==="1"){
    setOpen(true);
    const target=r.threads.find(t=>t.id===requested);
    if(target)setThread(target.id);
   }
   if(!r.staff&&r.threads[0])setThread(r.threads[0].id);
  }).catch(()=>{});
  const heartbeat=()=>{if(!document.hidden)void api("presence",{typing:Date.now()-typing.current<6000}).catch(()=>{});};
  heartbeat();const timer=setInterval(heartbeat,12000);document.addEventListener("visibilitychange",heartbeat);
  return()=>{alive=false;clearInterval(timer);document.removeEventListener("visibilitychange",heartbeat);};
 },[]);
 useEffect(()=>{
  let alive=true,checking=false;
  const check=async()=>{
   if(document.hidden||checking)return;
   checking=true;
   try{
    const r=await api("unread");if(!alive)return;
    setUnread(r.count||0);
    if(!r.latest){lastNotice.current=null;return;}
    if(lastNotice.current!==r.latest.id){
     lastNotice.current=r.latest.id;
     setPreview(r.latest);
     clearTimeout(previewTimer.current);
     previewTimer.current=setTimeout(()=>{if(alive)setPreview(null);},5000);
    }
   }catch{}finally{checking=false;}
  };
  void check();const timer=setInterval(check,2500);
  document.addEventListener("visibilitychange",check);window.addEventListener("focus",check);
  return()=>{alive=false;clearInterval(timer);clearTimeout(previewTimer.current);document.removeEventListener("visibilitychange",check);window.removeEventListener("focus",check);};
 },[]);
 function openNotice(){
  if(preview?.conversa_id){selected.current=preview.conversa_id;setThread(preview.conversa_id);}
  clearTimeout(previewTimer.current);setPreview(null);setOpen(true);setError("");
 }
  useEffect(()=>{
  if(!open)return;let alive=true;
  const tick=async()=>{
   if(document.hidden)return;
   try{
    const r=await api("open");if(!alive)return;
    setStaff(r.staff);setThreads(r.threads);
    if(!r.staff&&r.threads[0])setThread(r.threads[0].id);
    if(selected.current)await reload(selected.current,!document.hidden&&document.hasFocus()&&!history);
   }catch(e){if(alive)setError(e.message);}
  };
  void tick();const timer=setInterval(tick,2500);document.addEventListener("visibilitychange",tick);window.addEventListener("focus",tick);return()=>{alive=false;clearInterval(timer);document.removeEventListener("visibilitychange",tick);window.removeEventListener("focus",tick);};
 },[open,reload,history]);
 useEffect(()=>{if(open&&thread){setMessages([]);setPresence(null);setReply(null);setFavorites([]);setOnlyFavorites(false);setError("");void reload(thread,!document.hidden&&document.hasFocus()&&!history).catch(e=>setError(e.message));}},[open,thread,reload]);
 useEffect(()=>{const el=list.current;if(el)el.scrollTop=el.scrollHeight;},[messages,open]);
 useEffect(()=>{
  const improve=()=>{setKind("melhoria");setOpen(true);setHistory(null);};
  window.addEventListener("arthur-support-improvement",improve);return()=>window.removeEventListener("arthur-support-improvement",improve);
 },[]);
 async function send(){
  if(!thread||busy||(!text.trim()&&!files.length))return;
  setBusy(true);setError("");
  try{
   let attachments=[];
   if(files.length){
    const {uploads}=await api("upload",{thread,files:files.map(f=>({name:f.name,size:f.size,type:f.type}))});
    attachments=await Promise.all(uploads.map(async(u,i)=>{
     const {error:e}=await supabase.storage.from("arthur-anexos").uploadToSignedUrl(u.path,u.token,files[i],{contentType:files[i].type||"application/octet-stream"});
     if(e)throw new Error("Não foi possível anexar "+files[i].name);
     return {path:u.path,name:u.name,type:u.type};
    }));
   }
   await api("send",{thread,text,files:attachments,tipo:kind,replyTo:reply?.id});setText("");setFiles([]);setKind("mensagem");setReply(null);typing.current=0;
   await reload(thread,true);
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 async function favoriteMessage(id,enabled){
  setError("");
  try{await api("favorite",{thread,id,enabled});await reload(thread,true);}
  catch(e){setError(e.message);}
 }
 function replyMessage(m){setReply(m);setTimeout(()=>composer.current?.focus(),0);}
 async function resolve(id,status){
  setBusy(true);setError("");
  try{await api("resolve",{thread,id,status});await reload(thread,true);}catch(e){setError(e.message);}finally{setBusy(false);}
 }
 const getPreview=useCallback(async f=>(await api("download",{thread,path:f.path})).url,[thread]);
 function stageFiles(incoming){
  if(busy||!incoming.length)return;
  if(incoming.some(f=>f.size>15*1024*1024)||files.length+incoming.length>10){setError("Até 10 arquivos de 15 MB.");return;}
  setError("");setFiles(old=>[...old,...incoming].slice(0,10));
 }
 async function download(f){
  try{const r=await api("download",{thread,path:f.path});const a=document.createElement("a");a.href=r.url;a.target="_blank";a.rel="noreferrer";a.click();}
  catch(e){setError(e.message);}
 }
 async function viewHistory(id){
  setError("");try{const r=await api(id?"history_messages":"history",id?{id}:{});setHistory(id?{messages:r.messages}:{conversations:r.conversations});}catch(e){setError(e.message);}
 }
 const online=presence?.visto_em&&Date.now()-Date.parse(presence.visto_em)<35000;
 const isTyping=online&&Date.parse(presence?.digitando_ate||"")>Date.now();
 return <>
  <button className="support-launch" type="button" aria-label="Abrir suporte" onClick={()=>{setOpen(v=>!v);setError("");}}>💬 <span>Suporte</span>{unread>0&&<b className="support-unread" aria-label={unread+" mensagens não lidas"}>{unread>99?"99+":unread}</b>}</button>
  {preview&&(!open||(staff&&preview.conversa_id!==thread))&&<button type="button" className="support-notice" onClick={openNotice}>
   <strong>{preview.nome||"Suporte"}</strong><span>{preview.texto||"📎 Arquivo recebido"}</span>
  </button>}
  {open&&<section className="support-panel" aria-label="Suporte Arthur">
   <header><div><strong>💬 {staff?"Elias · Suporte":"Suporte Arthur"}</strong>
    <small><i className={online?"online":""}/> {isTyping?"Digitando…":online?"Online":presence?.visto_em?"Visto por último "+stamp(presence.visto_em):"Offline"}</small></div>
    <button type="button" onClick={()=>setOpen(false)} aria-label="Fechar suporte">×</button></header>
   {staff&&<div className="support-inbox"><select value={thread} onChange={e=>{setThread(e.target.value);setHistory(null);}}>
    <option value="">Selecionar conversa</option>{threads.map(t=><option key={t.id} value={t.id}>{t.nome}</option>)}</select>
    <button type="button" onClick={()=>void viewHistory()}>Chats do Arthur</button></div>}
   {history&&staff?<div className="support-history"><button onClick={()=>setHistory(null)}>← Voltar ao suporte</button>
    {history.conversations?.map(c=><button key={c.id} onClick={()=>void viewHistory(c.id)}>{c.titulo} · {c.pasta}</button>)}
    {history.messages?.map(m=><p key={m.id}><b>{m.papel}</b> · {m.conteudo}</p>)}</div>:
   <><div className="support-filter"><button type="button" onClick={()=>setOnlyFavorites(v=>!v)}>{onlyFavorites?"← Todas as mensagens":"★ Favoritos"}</button></div>
   <div className="support-messages" ref={list}>
    {!thread&&<p>Selecione uma conversa para responder.</p>}
    {onlyFavorites&&!favorites.length&&<p>Nenhuma mensagem favorita nesta conversa.</p>}
    {messages.filter(m=>!onlyFavorites||favorites.includes(m.id)).map(m=><SupportMessage key={m.id} message={m} mine={m.origem===(staff?"suporte":"usuario")} favorite={favorites.includes(m.id)} quoted={messages.find(x=>x.id===m.resposta_a)} onReply={replyMessage} onFavorite={(id,v)=>void favoriteMessage(id,v)} getPreview={getPreview} onDownload={f=>void download(f)}>
     {staff&&m.tipo==="melhoria"&&m.situacao==="aberta"&&<div><button disabled={busy} onClick={()=>void resolve(m.id,"feita")}>✓ Marcar como feito</button> <button disabled={busy} onClick={()=>void resolve(m.id,"aprovada")}>Aprovar</button></div>}
    </SupportMessage>)}
   </div></>}
   {!history&&thread&&<footer>
    {!staff&&<select value={kind} onChange={e=>setKind(e.target.value)}><option value="mensagem">Mensagem</option><option value="melhoria">🛠 Solicitar melhoria</option></select>}
    {reply&&<div className="support-reply-preview"><span>↩ Respondendo a {reply.texto||"📎 Anexo"}</span><button type="button" onClick={()=>setReply(null)} aria-label="Cancelar resposta">×</button></div>}
    <textarea ref={composer} value={text} onPaste={e=>{const pasted=Array.from(e.clipboardData?.files||[]);if(pasted.length){e.preventDefault();stageFiles(pasted);}}} onChange={e=>{setText(e.target.value);typing.current=Date.now();if(typing.current-lastTyping.current>2500){lastTyping.current=typing.current;void api("presence",{typing:true}).catch(()=>{});}}} placeholder={kind==="melhoria"?"Descreva o ajuste desejado…":"Escreva uma mensagem…"} rows={2}/>
    <SupportAttachments files={files} onRemove={i=>setFiles(old=>old.filter((_,n)=>n!==i))}/>
    <div><input ref={input} type="file" multiple hidden onChange={e=>{const f=Array.from(e.target.files||[]);e.target.value="";stageFiles(f);}}/>
    <button type="button" disabled={busy} onClick={()=>input.current?.click()}>📎 Anexar</button> <button type="button" disabled={busy||(!text.trim()&&!files.length)} onClick={()=>void send()}>{busy?"Enviando…":"Enviar"}</button></div>
   </footer>}
   {error&&<p className="support-error" role="alert">{error}</p>}
  </section>}
  <style jsx global>{`
   .support-launch{position:fixed;right:18px;bottom:18px;z-index:80;border:1px solid #727582;border-radius:24px;background:#242733;color:#fff;padding:10px 14px;box-shadow:0 3px 15px #0004;cursor:pointer}
   .support-unread{position:absolute;top:-6px;right:-5px;min-width:20px;height:20px;padding:0 4px;display:grid;place-items:center;border-radius:12px;background:#e34b54;color:white;font-size:11px;border:2px solid #242733;line-height:1}
   .support-notice{position:fixed;right:18px;bottom:72px;z-index:80;display:grid;gap:4px;text-align:left;width:min(285px,calc(100vw - 30px));padding:12px 15px;border:1px solid #727582;border-radius:14px;background:#282c36;color:#fff;box-shadow:0 5px 20px #0004;cursor:pointer;animation:supportNoticeIn .18s ease-out}
   .support-notice strong{font-size:13px}.support-notice span{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
   @keyframes supportNoticeIn{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}
   @media(prefers-reduced-motion:reduce){.support-notice{animation:none}}
   .support-panel{position:fixed;right:18px;bottom:68px;z-index:81;width:min(370px,calc(100vw - 24px));height:min(550px,calc(100dvh - 90px));display:flex;flex-direction:column;background:#20232b;color:#f3f3f5;border:1px solid #555965;border-radius:16px;box-shadow:0 8px 32px #0006;overflow:hidden}
   .support-panel header,.support-panel footer,.support-inbox{padding:12px;display:flex;gap:8px;align-items:center;justify-content:space-between;background:#282c36}
   .support-panel header small,.support-panel article small{display:block;font-size:11px;opacity:.8;margin-top:4px}.support-panel i{display:inline-block;width:8px;height:8px;border-radius:50%;background:#777}.support-panel i.online{background:#36c978}
   .support-panel button,.support-panel select{border:1px solid #7776;border-radius:8px;background:#8882;color:inherit;padding:6px 9px;cursor:pointer;font:inherit}.support-panel select option{color:#222;background:white}
   .support-messages,.support-history{flex:1;min-height:0;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px}
   .support-panel article{max-width:88%;background:#353943;border-radius:12px;padding:9px;white-space:pre-wrap;overflow-wrap:anywhere}.support-panel article.mine{align-self:flex-end;background:#284e43}
   .support-panel .support-message{position:relative;touch-action:pan-y;align-self:flex-start;user-select:text}
   .support-panel .support-message.mine{align-self:flex-end}
   .support-bubble-content{transition:transform .12s ease-out}
   .support-panel .support-more{position:absolute;right:3px;top:3px;opacity:0;border:0;background:#242733;border-radius:50%;width:24px;height:24px;padding:0;line-height:1;font-size:18px}
   .support-message:hover .support-more,.support-message:focus-within .support-more,.support-message.menu-open .support-more{opacity:1}
   .support-message:hover .support-message-text,.support-message:focus-within .support-message-text{padding-right:17px}
   .support-panel .support-message-menu{display:flex;flex-direction:column;gap:3px;margin-top:6px;white-space:normal}
   .support-panel .support-message-menu button{text-align:left;font-size:13px;background:#262a33;border:0}
   .support-panel .support-quote,.support-reply-preview{display:block;border-left:3px solid #67bda2;background:#0002;padding:5px 8px;font-size:12px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
   .support-reply-preview{display:flex;align-items:center;justify-content:space-between;gap:6px}.support-reply-preview span{overflow:hidden;text-overflow:ellipsis}
   .support-filter{padding:5px 12px;text-align:right;background:#282c36}.support-filter button{font-size:11px;padding:4px 7px}
   @media(hover:none){.support-panel .support-more{display:none}.support-message-text{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}}
   .support-panel footer{display:grid;justify-content:stretch}.support-panel textarea{resize:vertical;min-height:48px;background:#171a20;color:inherit;border:1px solid #7776;border-radius:8px;padding:8px;font:inherit}.support-error{color:#ffb7b7;padding:5px 12px;font-size:12px}
   @media(max-width:760px){.support-launch{right:10px;bottom:max(8px,env(safe-area-inset-bottom));padding:8px}.support-launch span{display:none}.support-notice{right:10px;bottom:52px}.support-panel{right:10px;bottom:48px}}
  `}</style>
 </>;
}

