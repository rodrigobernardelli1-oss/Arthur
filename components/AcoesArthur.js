"use client";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

const labels = {
  criar_financeiro: "Adicionar lançamento financeiro",
  baixar_financeiro: "Dar baixa no lançamento",
  registrar_setor: "Registrar no setor",
  atualizar_setor: "Atualizar registro do setor"
};
const fields = {setor:"Setor",referencia:"Referência",descricao:"Descrição",tipo:"Tipo",favorecido:"Favorecido",documento:"Documento",valor:"Valor",vencimento:"Vencimento",data:"Data",banco:"Banco",forma:"Forma",status:"Status",detalhes:"Detalhes",registro_id:"ID do registro"};
function display(key, value) {
  if (key==="valor" && typeof value==="number") return value.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
  if (["data","vencimento"].includes(key) && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split("-").reverse().join("/");
  return String(value);
}
const box = {border:"1px solid #8886",borderRadius:12,padding:14,margin:"10px 0",fontSize:14};
const button = {border:"1px solid #8887",borderRadius:8,padding:"8px 12px",cursor:"pointer",font:"inherit"};
export function PropostasArthur({requestId}) {
  const [items,setItems]=useState([]), [busy,setBusy]=useState(""), [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    if (!requestId) return;
    supabase.from("arthur_acoes_pendentes").select("id,acao,dados,status,resultado")
      .eq("request_id",requestId).order("criado_em").then(({data,error})=>{
        if(active && !error) setItems(data||[]);
      });
    return ()=>{active=false;};
  },[requestId]);
  async function decide(id, confirm) {
    if (busy) return;
    setBusy(id); setError("");
    const {data,error}=await supabase.rpc("arthur_decidir_acao",{p_id:id,p_confirmar:confirm});
    if (error) setError(error.message || "Não foi possível concluir. Confira o registro antes de tentar novamente.");
    else if (data?.status) setItems(old=>old.map(x=>x.id===id?{...x,status:data.status,resultado:data.resultado}:x));
    setBusy("");
  }
  return items.length ? <div>{items.map(item=><div key={item.id} style={box}>
    <strong>{labels[item.acao] || "Ação"}</strong>
    <dl style={{margin:"8px 0"}}>{Object.entries(item.dados||{}).filter(([k,v])=>fields[k] && v!=="" && v!=null).map(([k,v])=>
      <div key={k} style={{display:"flex",gap:8,flexWrap:"wrap"}}><dt style={{opacity:.75}}>{fields[k]}</dt><dd style={{margin:0,overflowWrap:"anywhere"}}>{display(k,v)}</dd></div>)}</dl>
    {item.status==="pendente" ? <>
      <p>Deseja integrar esta alteração ao banco?</p>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        <button type="button" style={{...button,background:"#2563eb",color:"white"}} disabled={!!busy} onClick={()=>decide(item.id,true)}>{busy===item.id?"Aguarde…":"Confirmar alteração"}</button>
        <button type="button" style={button} disabled={!!busy} onClick={()=>decide(item.id,false)}>Não integrar</button>
      </div>
    </> : <p role="status">{item.status==="confirmada"?"Alteração confirmada no banco.":"Proposta cancelada. Nenhum registro foi alterado."}</p>}
  </div>)}{error && <p role="alert">{error}</p>}</div> : null;
}

export function RegistrosSetor({setor}) {
  const [rows,setRows]=useState([]),[error,setError]=useState(""),[open,setOpen]=useState(false);
  useEffect(()=>{
    let active=true;
    supabase.from("arthur_registros_operacionais").select("id,referencia,descricao,status,data_referencia,detalhes,atualizado_em")
      .eq("setor",setor).order("atualizado_em",{ascending:false}).limit(100)
      .then(({data,error})=>{if(active){setRows(data||[]);setError(error ? "Não foi possível carregar os registros operacionais. Confira a migração do Supabase." : "");}});
    return ()=>{active=false;};
  },[setor]);
  return <section style={box}>
    <button type="button" style={{...button,background:"transparent",color:"inherit"}} onClick={()=>setOpen(!open)} aria-expanded={open}>
      {open?"▴":"▾"} Atualizações operacionais ({rows.length})
    </button>
    {error && <p role="alert">{error}</p>}
    {open && <><p style={{opacity:.75}}>Registros confirmados pelo agente. As fotografias históricas permanecem preservadas.</p>
      {rows.length===0 && !error && <p>Nenhuma atualização registrada.</p>}
      {rows.map(r=><article key={r.id} style={{borderTop:"1px solid #8885",padding:"10px 0"}}>
        <strong>{r.referencia} · {r.descricao}</strong>
        {r.status && <div>Status {r.status}</div>}
        {r.data_referencia && <div>Data {display("data",r.data_referencia)}</div>}
        {r.detalhes && <div style={{whiteSpace:"pre-wrap"}}>{r.detalhes}</div>}
      </article>)}
    </>}
  </section>;
}
