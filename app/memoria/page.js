"use client";

import {useEffect,useState} from "react";
import Shell from "../../components/Shell";
import BuscarArthur from "../../components/BuscarArthur";
import MemoryFiles from "../../components/MemoryFiles";
import MemoryOrders from "../../components/MemoryOrders";
import {supabase} from "../../lib/supabase";
import {memoryColumns} from "../../lib/confirmed-payment-memory.mjs";

const groups=[
  ["pagamentos","Pagamentos confirmados"],
  ["os","Ordens de serviço"],
  ["arquivos","Arquivos"],
  ["pesquisa","Pesquisar memória"]
];
const br=date=>date?date.slice(0,10).split("-").reverse().join("/"):"Data não informada";
const money=value=>value==null?"Valor não informado":Number(value).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});

export default function Memoria(){
  const [section,setSection]=useState("pagamentos");
  const [fileId,setFileId]=useState("");
  const [rows,setRows]=useState([]);
  const [page,setPage]=useState(0);
  const [more,setMore]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  useEffect(()=>{
    const params=new URLSearchParams(window.location.search);
    const file=params.get("arquivo");
    if(file&&/^\d+:\d+$/.test(file)){setFileId(file);setSection("arquivos");}
    else if(["arquivos","os"].includes(params.get("secao")))setSection(params.get("secao"));
  },[]);
  useEffect(()=>{
    if(section!=="pagamentos")return;
    let active=true;
    async function load(){
      setLoading(true);setError("");
      const {data:{user},error:authError}=await supabase.auth.getUser();
      if(authError||!user)throw new Error("Entre novamente no Arthur para consultar a Memória.");
      const {data,error:queryError}=await supabase.from("arthur_memoria_pagamentos").select(memoryColumns)
        .eq("usuario_id",user.id).order("efetivado_em",{ascending:false,nullsFirst:false}).order("id",{ascending:false})
        .range(page*30,page*30+30);
      if(queryError)throw new Error("A Memória de pagamentos está indisponível no momento.");
      if(active){setRows(data.slice(0,30));setMore(data.length>30);setLoading(false);}
    }
    load().catch(e=>{if(active){setError(e.message);setLoading(false);}});
    return ()=>{active=false;};
  },[page,section]);

  return <Shell titulo="🧠 Memória">
    <nav className="memory-sections" aria-label="Seções da Memória">
      {groups.map(([key,label])=><button key={key} type="button" aria-pressed={section===key} onClick={()=>setSection(key)}>{label}</button>)}
      <a href="/configuracoes?secao=conhecimento">Base de conhecimento</a>
    </nav>
    {section==="os"?<MemoryOrders/>:section==="arquivos"?<MemoryFiles selectedId={fileId}/>:section==="pesquisa"?<BuscarArthur/>:<>
      {loading?<p role="status">Carregando pagamentos…</p>:error?<p role="alert">{error}</p>:rows.length===0?<p>Nenhum pagamento confirmado na Memória.</p>:
        <div className="memory-table">
          <table>
            <thead><tr><th>Favorecido</th><th>Data do pagamento</th><th>Valor</th><th>Situação</th><th>Origem</th></tr></thead>
            <tbody>{rows.map(row=><tr key={row.id}>
              <td><strong>{row.favorecido}</strong>{row.documento&&<small>{row.documento}</small>}</td>
              <td>{br(row.efetivado_em)}</td>
              <td>{money(row.valor)}</td>
              <td>{row.parcial?"✅ Pagamento parcial":"✅ Pago no chat"}</td>
              <td><a href={"/agente?conversa="+encodeURIComponent(row.conversa_id)}>Abrir conversa</a></td>
            </tr>)}</tbody>
          </table>
        </div>}
      <div className="memory-pages">
        {page>0&&<button type="button" disabled={loading} onClick={()=>setPage(page-1)}>Anteriores</button>}
        {more&&<button type="button" disabled={loading} onClick={()=>setPage(page+1)}>Mais pagamentos</button>}
      </div>
    </>}
    <style jsx>{`
      .memory-sections,.memory-pages{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 20px}
      .memory-sections button,.memory-sections a,.memory-pages button{padding:9px 14px;border:1px solid #8a8d995d;border-radius:9px;background:transparent;color:inherit;font:inherit;text-decoration:none;cursor:pointer}
      .memory-sections button[aria-pressed=true]{background:#2563eb;color:#fff;border-color:#2563eb}
      .memory-table{overflow:auto}
      .memory-table table{min-width:630px;width:100%;border-collapse:collapse}
      .memory-table th,.memory-table td{text-align:left;padding:10px;border-bottom:1px solid #8884}
      .memory-table small{display:block;opacity:.75}
    `}</style>
  </Shell>;
}
