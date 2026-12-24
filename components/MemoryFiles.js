"use client";

import {useEffect,useState} from "react";
import {supabase} from "../lib/supabase";
import AttachmentPreviews from "./AttachmentPreviews";

const PAGE_SIZE=20;

export default function MemoryFiles({selectedId=""}){
  const [input,setInput]=useState("");
  const [term,setTerm]=useState("");
  const [fileId,setFileId]=useState(selectedId);
  const [page,setPage]=useState(0);
  const [rows,setRows]=useState([]);
  const [more,setMore]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    async function load(){
      setLoading(true);setError("");
      const {data:{user},error:authError}=await supabase.auth.getUser();
      if(authError||!user)throw new Error("Entre novamente no Arthur para consultar os arquivos.");
      let query=supabase.from("arthur_arquivos_memoria")
        .select("id,conversa_id,mensagem_id,nome,mime_type,caminho,bucket,titulo,pasta,papel,criado_em")
        .eq("usuario_id",user.id);
      const filter=term.replace(/[^\p{L}\p{N} .-]/gu," ").replace(/\s+/g," ").trim();
      if(fileId)query=query.eq("id",fileId);
      else if(filter)query=query.or(["nome","titulo","pasta","contexto"].map(key=>key+".ilike.%"+filter+"%").join(","));
      const {data,error:readError}=await query.order("criado_em",{ascending:false,nullsFirst:false})
        .order("mensagem_id",{ascending:false}).order("arquivo_ordem").range(page*PAGE_SIZE,(page+1)*PAGE_SIZE);
      if(readError)throw new Error("O catálogo de arquivos está indisponível no momento.");
      if(active){setRows(data.slice(0,PAGE_SIZE));setMore(data.length>PAGE_SIZE);setLoading(false);}
    }
    load().catch(e=>{if(active){setError(e.message);setLoading(false);}});
    return ()=>{active=false;};
  },[page,term,fileId]);
  function search(event){
    event.preventDefault();
    setFileId("");setPage(0);setTerm(input.trim().slice(0,120));
  }
  return <section className="memory-files">
    <form onSubmit={search} role="search">
      <label>Buscar arquivos<input value={input} onChange={event=>setInput(event.target.value)} placeholder="Nome do arquivo, fornecedor ou assunto" maxLength={120}/></label>
      <button type="submit">Buscar</button>
      {fileId&&<button type="button" onClick={()=>setFileId("")}>Ver todos</button>}
    </form>
    {loading?<p role="status">Carregando arquivos…</p>:error?<p role="alert">{error}</p>:rows.length===0?<p>Nenhum arquivo encontrado.</p>:
      <ul>{rows.map(row=><li key={row.id}>
        {row.caminho?<AttachmentPreviews files={[{name:row.nome,mimeType:row.mime_type,storagePath:row.caminho,storageBucket:row.bucket}]}/>:
          <><strong>{row.nome}</strong><small>Referência importada · arquivo original indisponível no Arthur</small></>}
        <small>{row.papel==="assistant"?"Arthur":"Usuário"} · {row.pasta||"Chat"}{row.criado_em?" · "+new Date(row.criado_em).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"}):""}</small>
        <a href={"/agente?conversa="+encodeURIComponent(row.conversa_id)+"#mensagem-"+row.mensagem_id}>{row.titulo||"Abrir conversa de origem"}</a>
      </li>)}</ul>}
    {!loading&&!error&&<div className="pages">
      {page>0&&<button type="button" onClick={()=>setPage(page-1)}>Anteriores</button>}
      {more&&<button type="button" onClick={()=>setPage(page+1)}>Mais arquivos</button>}
    </div>}
    <style jsx>{`
      form,.pages{display:flex;flex-wrap:wrap;align-items:end;gap:8px;margin-bottom:18px}
      label{display:grid;gap:5px;flex:1;min-width:min(100%,240px)}
      button,input{padding:9px 12px;border:1px solid #8886;border-radius:8px;background:transparent;color:inherit;font:inherit}
      button{cursor:pointer}
      ul{padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,255px),1fr));gap:12px;list-style:none}
      li{min-width:0;padding:12px;border:1px solid #8884;border-radius:10px;overflow-wrap:anywhere}
      small{display:block;margin:5px 0;opacity:.8}
    `}</style>
  </section>;
}
