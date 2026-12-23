"use client";
import {useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {makeMegaSulPdf} from "../lib/mega-sul-pdf";
function download(blob,name){
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export default function ChatCreateMenu({latest="",disabled=false,onSelect,onAttach,artMode=false}){
 const [menu,setMenu]=useState(false),[mode,setMode]=useState(""),[title,setTitle]=useState(""),[body,setBody]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[image,setImage]=useState("");
 const dialog=useRef(null);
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
 return <div className="chat-create">
  <button type="button" className="create-plus" aria-label="Criar arquivo" aria-expanded={menu} disabled={disabled} onClick={()=>setMenu(!menu)}>＋</button>
  {menu&&<div className="create-options"><button type="button" onClick={()=>{setMenu(false);onAttach?.();}}>📎 {artMode?"Anexar arte / referência":"Anexar arquivo"}</button>{!artMode&&<><button type="button" onClick={()=>open("pdf")}>▤ Gerar PDF</button><button type="button" onClick={()=>open("image")}>▧ Gerar imagem</button><button type="button" onClick={openExport}>⌕ Exportar busca global</button><button type="button" onClick={()=>{setMenu(false);window.dispatchEvent(new Event("arthur-support-improvement"));}}>🛠 Solicitar melhoria</button></>}<button type="button" onClick={()=>setMenu(false)}>Fechar</button></div>}
  <dialog ref={dialog} className="create-dialog" onClose={()=>{setMode("");setImage("");}}>
   <h3>{mode==="export"?"Exportar busca global":mode==="pdf"?"Gerar PDF":"Gerar imagem"}</h3>
   {mode==="pdf"&&<label>Título<input value={title} onChange={e=>setTitle(e.target.value)}/></label>}
   {mode==="export" ? <><p>Busca em todas as fontes autorizadas e nos seus chats. Deixe vazio para exportar tudo que estiver disponível.</p><label>Termos de busca<input value={body} onChange={e=>setBody(e.target.value)} placeholder="Nome, OS ou assunto"/></label></> : <label>{mode==="pdf"?"Conteúdo do relatório":"Descreva a imagem"}<textarea rows={8} value={body} onChange={e=>setBody(e.target.value)}/></label>}
   {error&&<p role="alert">{error}</p>}
   {image&&<><img src={"data:image/png;base64,"+image} alt="Imagem gerada" style={{maxWidth:"100%",maxHeight:320}}/><button type="button" onClick={()=>{const a=document.createElement("a");a.href="data:image/png;base64,"+image;a.download="imagem.png";a.click();}}>Baixar imagem</button></>}
   <div><button type="button" disabled={busy} onClick={generate}>{busy?"Processando…":mode==="export"?"Exportar":"Gerar"}</button> <button type="button" disabled={busy} onClick={()=>dialog.current?.close()}>Fechar</button></div>
  </dialog>
  <style jsx>{`
   .chat-create{position:relative;display:inline-flex}.create-plus{border:1px solid #8885;background:#8881;color:inherit;border-radius:50%;width:34px;height:34px;font-size:22px;cursor:pointer;line-height:1}
   .create-options{position:absolute;bottom:42px;left:0;z-index:10;display:grid;min-width:155px;background:var(--panel,#26272c);color:var(--text,#eee);border:1px solid #8885;border-radius:12px;padding:5px;box-shadow:0 6px 22px #0003}
   .create-options button,.create-dialog button{border:0;background:transparent;color:inherit;text-align:left;padding:9px;border-radius:7px;cursor:pointer}.create-options button:hover,.create-dialog button:hover{background:#8882}
   .create-dialog{width:min(540px,90vw);max-height:85dvh;overflow:auto;background:var(--panel,#26272c);color:var(--text,#eee);border:1px solid #8885;border-radius:16px;padding:20px}
   .create-dialog::backdrop{background:#0008}.create-dialog label{display:grid;gap:6px;margin:10px 0}.create-dialog input,.create-dialog textarea{font:inherit;color:inherit;background:#8881;border:1px solid #8885;border-radius:8px;padding:9px;box-sizing:border-box;width:100%}
  `}</style>
 </div>;
}

