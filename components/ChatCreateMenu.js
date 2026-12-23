"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {makeMegaSulPdf} from "../lib/mega-sul-pdf";
function download(blob,name){
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export default function ChatCreateMenu({latest="",disabled=false,onSelect,onAttach,onCommand,artMode=false}){
 const [menu,setMenu]=useState(false),[mode,setMode]=useState(""),[title,setTitle]=useState(""),[body,setBody]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[image,setImage]=useState("");
 const dialog=useRef(null),root=useRef(null);
 useEffect(()=>{
  if(!menu)return;
  const outside=e=>{if(!root.current?.contains(e.target))setMenu(false);};
  const key=e=>{if(e.key==="Escape")setMenu(false);};
  document.addEventListener("pointerdown",outside);document.addEventListener("keydown",key);
  return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",key);};
 },[menu]);
 function open(kind){
  if(onSelect){setMenu(false);onSelect(kind);return;}
  setMenu(false);setMode(kind);setTitle(kind==="pdf"?"Relatório Mega Sul":"");setBody(kind==="pdf"?latest:"");setError("");setImage("");dialog.current?.showModal();
 }
 function openExport(){
  setMenu(false);setMode("export");setBody("");setError("");setImage("");dialog.current?.showModal();
 }
 async function generate(){
  setError("");
  if(mode==="export"){
   setBusy(true);
   try {
    const {data}=await supabase.auth.getSession();
    const response=await fetch("/api/historico-global?q="+encodeURIComponent(body.trim()),{
      headers:{Authorization:"Bearer "+(data.session?.access_token||"")}
    });
    if(!response.ok)throw new Error("Não consegui exportar. Entre novamente e tente outra vez.");
    const blob=await response.blob();
    const tail=await blob.slice(Math.max(0,blob.size-12000)).text();
    const complete=tail.includes('"type":"cobertura","completa":true');
    download(blob,complete?"Arthur-busca-global.jsonl":"Arthur-busca-global-parcial.jsonl");
    if(!complete)setError("A exportação ficou parcial. Confira as fontes com erro no final do arquivo ou refine a busca.");
    else dialog.current?.close();
   }catch(e){setError(e.message);}finally{setBusy(false);}
   return;
  }
  if(!body.trim()){setError("Informe o conteúdo ou a descrição.");return;}
  if(mode==="pdf"){download(makeMegaSulPdf(body,title||"Relatório Mega Sul"),"MegaSul-relatorio.pdf");return;}
  setBusy(true);
  try{
   const {data}=await supabase.auth.getSession();
   const r=await fetch("/api/gerar-imagem",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+(data.session?.access_token||"")},body:JSON.stringify({prompt:body})});
   const result=await r.json();if(!r.ok)throw new Error(result.error||"Falha ao gerar imagem.");setImage(result.image);
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 const items=[
  ["attach","Adicionar fotos e arquivos","Enviar do dispositivo",()=>{setMenu(false);onAttach?.();}],
  ...(!artMode?[
   ["pdf","Gerar PDF","Criar um documento para baixar",()=>open("pdf")],
   ["image","Gerar imagem","Criar uma imagem",()=>open("image")],
   ["search","Buscar informações","Consultar as fontes do Arthur",()=>{setMenu(false);onCommand?.("buscar");}],
   ["scan","Varredura completa","Conferir todas as fontes disponíveis",()=>{setMenu(false);onCommand?.("varredura");}],
   ["download","Exportar busca global","Baixar resultados das fontes",openExport],
   ["settings","Solicitar melhoria","Enviar ao suporte",()=>{setMenu(false);window.dispatchEvent(new Event("arthur-support-improvement"));}]
  ]:[])
 ];
 return <div ref={root} className="chat-create">
  <button type="button" className="create-plus" aria-label="Adicionar ferramentas e arquivos" aria-expanded={menu} disabled={disabled} onClick={()=>setMenu(!menu)}><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg></button>
  {menu&&<div className="create-options" role="menu">{items.map(([icon,label,detail,action])=><button type="button" key={icon} role="menuitem" onClick={action}><ToolIcon name={icon}/><span><b>{label}</b><small>{detail}</small></span></button>)}</div>}
  <dialog ref={dialog} className="create-dialog" onClose={()=>{setMode("");setImage("");}}>
   <h3>{mode==="export"?"Exportar busca global":mode==="pdf"?"Gerar PDF":"Gerar imagem"}</h3>
   {mode==="pdf"&&<label>Título<input value={title} onChange={e=>setTitle(e.target.value)}/></label>}
   {mode==="export" ? <><p>Busca em todas as fontes autorizadas e nos seus chats. Deixe vazio para exportar tudo que estiver disponível.</p><label>Termos de busca<input value={body} onChange={e=>setBody(e.target.value)} placeholder="Nome, OS ou assunto"/></label></> : <label>{mode==="pdf"?"Conteúdo do relatório":"Descreva a imagem"}<textarea rows={8} value={body} onChange={e=>setBody(e.target.value)}/></label>}
   {error&&<p role="alert">{error}</p>}
   {image&&<><img src={"data:image/png;base64,"+image} alt="Imagem gerada" style={{maxWidth:"100%",maxHeight:320}}/><button type="button" onClick={()=>{const a=document.createElement("a");a.href="data:image/png;base64,"+image;a.download="imagem.png";a.click();}}>Baixar imagem</button></>}
   <div><button type="button" disabled={busy} onClick={generate}>{busy?"Processando…":mode==="export"?"Exportar":"Gerar"}</button> <button type="button" disabled={busy} onClick={()=>dialog.current?.close()}>Fechar</button></div>
  </dialog>
  <style jsx>{`
   .chat-create{position:relative;display:inline-flex;flex:none}.create-plus{display:grid;place-items:center;border:0;background:transparent;color:inherit;border-radius:50%;width:36px;height:36px;cursor:pointer}
   .create-plus:hover,.create-options button:hover{background:#8882}
   .create-options{position:absolute;bottom:calc(100% + 10px);left:0;z-index:35;display:grid;width:min(330px,calc(100vw - 55px));max-height:min(440px,55dvh);overflow:auto;background:#282a32;color:#ededf1;border:1px solid #8885;border-radius:16px;padding:6px;box-shadow:0 8px 28px #0004}
   .create-options button,.create-dialog button{border:0;background:transparent;color:inherit;text-align:left;padding:9px;border-radius:8px;cursor:pointer}
   .create-options button{display:flex;align-items:center;gap:12px}.create-options span{display:grid;gap:2px}.create-options b{font-size:13px;font-weight:550}.create-options small{font-size:11px;opacity:.65}.create-options svg{flex:none;color:#a8bde9}
   .create-dialog{width:min(540px,90vw);max-height:85dvh;overflow:auto;background:var(--panel,#26272c);color:var(--text,#eee);border:1px solid #8885;border-radius:16px;padding:20px}
   .create-dialog::backdrop{background:#0008}.create-dialog label{display:grid;gap:6px;margin:10px 0}.create-dialog input,.create-dialog textarea{font:inherit;color:inherit;background:#8881;border:1px solid #8885;border-radius:8px;padding:9px;box-sizing:border-box;width:100%}
  `}</style>
 </div>;
}


function ToolIcon({name}){
 const paths={
  attach:"M8 12l6-6a4 4 0 0 1 6 6l-8 8a6 6 0 0 1-8-8l8-8",
  pdf:"M6 3h8l5 5v13H6z M14 3v6h5 M9 14h7 M9 17h5",
  image:"M3 5h18v14H3z M4 16l5-5 4 4 3-3 5 5 M15 8h.01",
  search:"M10 17a7 7 0 1 1 0-14 7 7 0 0 1 0 14z M15 15l6 6",
  scan:"M3 8V3h5 M16 3h5v5 M21 16v5h-5 M8 21H3v-5 M5 12h14",
  download:"M12 3v12m-5-5 5 5 5-5 M4 17v4h16v-4",
  settings:"M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l3 3 M16 16l3 3 M19 5l-3 3 M8 16l-3 3"
 };
 return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>;
}

