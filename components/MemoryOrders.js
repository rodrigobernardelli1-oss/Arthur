"use client";

import {useEffect,useState} from "react";
import {supabase} from "../lib/supabase";
import {osNumber} from "../lib/os-memory.mjs";

const labels={confirmada:"✅ Confirmada",documental:"📄 Em documento",divergente:"🔎 Dados a conferir",
  entregue:"✅ Entregue",fora_producao:"Fora da produção",historico:"Histórica"};
const pageSize=25;
const money=value=>value==null?"—":Number(value).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const date=value=>value?.split("-").reverse().join("/")||"—";

export default function MemoryOrders(){
  const [input,setInput]=useState("");
  const [search,setSearch]=useState("");
  const [status,setStatus]=useState("");
  const [page,setPage]=useState(0);
  const [rows,setRows]=useState([]);
  const [total,setTotal]=useState(0);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [download,setDownload]=useState("");
  useEffect(()=>{
    let active=true;
    async function load(){
      setLoading(true);setError("");
      const {data:{user},error:authError}=await supabase.auth.getUser();
      if(authError||!user)throw new Error("Entre novamente no Arthur para consultar as OS.");
      let q=supabase.from("arthur_memoria_os").select("*",{count:"exact"}).eq("usuario_id",user.id);
      if(status)q=q.eq("situacao",status);
      if(search)q=osNumber(search)?q.eq("numero",osNumber(search)):q.or(["cliente","descricao"].map(field=>field+".ilike.%"+search+"%").join(","));
      const {data,error:readError,count}=await q.order("numero",{ascending:false}).range(page*pageSize,(page+1)*pageSize-1);
      if(readError)throw new Error("A Memória de OS está indisponível.");
      if(active){setRows(data||[]);setTotal(count||0);setLoading(false);}
    }
    load().catch(e=>{if(active){setError(e.message);setLoading(false);}});
    return ()=>{active=false;};
  },[search,status,page]);
  async function downloadPdf(order){
    setDownload(order.numero);setError("");
    try{
      const {data:file,error:readError}=await supabase.from("arthur_arquivos_memoria").select("nome,bucket,caminho").eq("id",order.arquivo_id).maybeSingle();
      if(readError||!file?.caminho)throw new Error("Não encontrei o PDF vinculado.");
      const {data,error}=await supabase.storage.from(file.bucket).createSignedUrl(file.caminho,120,{download:file.nome});
      if(error||!data?.signedUrl)throw new Error("Não consegui preparar o PDF.");
      const link=document.createElement("a");
      link.href=data.signedUrl;link.download=file.nome;link.click();
    }catch(e){setError(e.message);}
    finally{setDownload("");}
  }
  return <section>
    <form onSubmit={event=>{event.preventDefault();setPage(0);setSearch(input.trim().replace(/^OS\s*/i,"").replace(/[^\p{L}\p{N} .-]/gu," ").trim());}}>
      <label>Buscar OS<input placeholder="Número da OS ou cliente" value={input} maxLength={100} onChange={event=>setInput(event.target.value)}/></label>
      <label>Situação<select value={status} onChange={event=>{setStatus(event.target.value);setPage(0);}}>
        <option value="">Todas</option>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select></label>
      <button type="submit">Buscar</button>
    </form>
    {error&&<p role="alert">{error}</p>}
    {loading?<p role="status">Carregando ordens de serviço…</p>:rows.length===0?<p>Nenhuma OS encontrada.</p>:<>
      <p>{total} {total===1?"ordem de serviço":"ordens de serviço"}</p>
      <div className="orders-table"><table>
        <thead><tr><th>OS</th><th>Cliente e produto</th><th>Entrega prevista</th><th>Qtd.</th><th>Valor da OS</th><th>Situação</th><th>Origem</th></tr></thead>
        <tbody>{rows.map(row=><tr key={row.id}>
          <td><strong>{row.numero}</strong></td>
          <td><strong>{row.cliente||"Cliente a informar"}</strong>{row.descricao&&<small>{row.descricao}</small>}</td>
          <td>{date(row.entrega_prevista)}</td><td>{row.quantidade?.toLocaleString("pt-BR")??"—"}</td><td>{money(row.valor)}</td>
          <td>{labels[row.situacao]}{row.observacao&&<small>{row.observacao}</small>}</td>
          <td>
            {row.arquivo_id?<button type="button" disabled={download===row.numero} onClick={()=>downloadPdf(row)}>Baixar PDF</button>:
              row.library_id&&<a href={"https://chatgpt.com/library?file_id="+encodeURIComponent(row.library_id)+"&account_id=personal"}>Abrir PDF na Biblioteca</a>}
            {row.conversa_id&&<small><a href={"/agente?conversa="+encodeURIComponent(row.conversa_id)}>Abrir conversa</a></small>}
            {row.fonte&&<small>{row.fonte}</small>}
          </td>
        </tr>)}</tbody>
      </table></div>
      <div className="pages">
        {page>0&&<button type="button" onClick={()=>setPage(page-1)}>Anteriores</button>}
        {(page+1)*pageSize<total&&<button type="button" onClick={()=>setPage(page+1)}>Mais OS</button>}
      </div>
    </>}
    <style jsx>{`
      form,.pages{display:flex;flex-wrap:wrap;align-items:end;gap:8px;margin:12px 0}
      label{display:grid;gap:5px}
      input,select,button{padding:8px 11px;border:1px solid #8887;border-radius:8px;background:transparent;color:inherit;font:inherit}
      option{color:#171717;background:#fff}
      button{cursor:pointer}
      .orders-table{overflow:auto}
      table{min-width:780px;width:100%;border-collapse:collapse}
      th,td{text-align:left;vertical-align:top;padding:10px;border-bottom:1px solid #8884}
      small{display:block;margin-top:3px;max-width:32ch;overflow-wrap:anywhere;opacity:.8}
    `}</style>
  </section>;
}
