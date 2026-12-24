"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { supabase } from "../lib/supabase";

const labels = {
  criar_financeiro: "Adicionar lançamento financeiro",
  baixar_financeiro: "Dar baixa no lançamento",
  registrar_setor: "Registrar no setor",
  atualizar_setor: "Atualizar registro do setor",
  excluir_financeiro: "Cancelar lançamento financeiro",
  excluir_setor: "Excluir registro do setor"
};
const fields = {setor:"Setor",referencia:"Referência",descricao:"Descrição",tipo:"Tipo",favorecido:"Favorecido",documento:"Documento",valor:"Valor",vencimento:"Vencimento",data:"Data",banco:"Banco",forma:"Forma",status:"Status",detalhes:"Detalhes",registro_id:"ID do registro"};
function display(key, value) {
  if (key==="valor" && typeof value==="number") return value.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
  if (["data","vencimento"].includes(key) && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split("-").reverse().join("/");
  return String(value);
}
const box = {border:"1px solid #8886",borderRadius:12,padding:14,margin:"10px 0",fontSize:14};
const button = {border:"1px solid #8887",borderRadius:8,padding:"8px 12px",cursor:"pointer",font:"inherit"};
export function PropostasArthur({requestId, compact=false, onDecided}) {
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
  async function decide(id, confirm, resume=false) {
    if (busy) return;
    setBusy(id); setError("");
    const item=items.find(x=>x.id===id);
    try {
      const payment=confirm && (item?.acao==="baixar_financeiro" || !!item?.dados?.baixa_documentada);
      const rpc=payment ? (item?.acao==="baixar_financeiro" ? "arthur_confirmar_baixa_v2" : "arthur_confirmar_pagamento") :
        ["excluir_financeiro","excluir_setor"].includes(item?.acao) ? "arthur_decidir_exclusao" : "arthur_decidir_acao";
      const {data,error}=await supabase.rpc(rpc,payment ? {p_id:id} : {p_id:id,p_confirmar:confirm});
      if (error) throw error;
      if (!data?.status) throw new Error("Não consegui confirmar a alteração.");
      setItems(old=>old.map(x=>x.id===id?{...x,status:data.status,resultado:data.resultado,
        baixaConcluida:!!data.resultado?.baixa_concluida}:x));
      if (payment && data.status==="confirmada" && data.mensagem) {
        window.dispatchEvent(new CustomEvent("arthur:pagamento-confirmado", {
          detail:{requestId:data.request_id,originalRequestId:requestId,content:data.mensagem}
        }));
      }
      if(confirm && !payment && data.status==="confirmada"){
        const verb=["excluir_financeiro","excluir_setor"].includes(item?.acao)?"Exclusão confirmada":"Alteração confirmada";
        const detail=[item?.dados?.descricao,item?.dados?.referencia].filter(Boolean).join(" · ");
        window.dispatchEvent(new CustomEvent("arthur:acao-confirmada", {
          detail:{requestId:"acao:"+id,originalRequestId:requestId,content:"✅ "+verb+(detail?" · "+detail:"")+"."}
        }));
      }
      if(data.status!=="pendente") onDecided?.(data.status,id);
    } catch(e) {
      setError(e?.message || "Não foi possível concluir. Confira o financeiro antes de tentar novamente.");
    } finally { setBusy(""); }
  }
  async function removeRecord(id) {
    if (busy || !window.confirm("Excluir o registro criado por esta ação?")) return;
    setBusy(id); setError("");
    try {
      const {data,error}=await supabase.rpc("arthur_excluir_registro_acao",{p_id:id});
      if (error || !data?.excluido_em) throw new Error(error?.message || "Não consegui excluir o registro.");
      setItems(old=>old.map(x=>x.id===id?{...x,resultado:data}:x));
    } catch(e) { setError(e.message || "Não consegui excluir o registro."); }
    finally { setBusy(""); }
  }
  return items.length ? <div>{items.map(item=><div key={item.id} style={box}>
    <strong>{item.dados?.baixa_documentada ? "Registrar e dar baixa no financeiro" : labels[item.acao] || "Ação"}</strong>
    <dl style={{margin:"8px 0"}}>{Object.entries(item.dados||{}).filter(([k,v])=>k!=="registro_id" && fields[k] && v!=="" && v!=null).map(([k,v])=>
      <div key={k} style={{display:"flex",gap:8,flexWrap:"wrap"}}><dt style={{opacity:.75}}>{k==="data" && item.acao==="baixar_financeiro" ? "Data do pagamento" : fields[k]}</dt><dd style={{margin:0,overflowWrap:"anywhere"}}>{k==="status" && item.dados?.baixa_documentada ? "Pago após confirmação" : display(k,v)}</dd></div>)}</dl>
    {item.dados?.parcial && <p>Baixa parcial · Valor pago {display("valor",item.dados.valor)}{item.dados.saldo_proposto!=null ? " · Saldo após baixa "+display("valor",item.dados.saldo_proposto) : ""}</p>}
    {item.dados?.data_assumida && <p>Data do pagamento sugerida. Confira antes de confirmar.</p>}
    {item.dados?.anexos?.length>0 && <p>Anexos · {item.dados.anexos.map(a=>a.nome).join(", ")}</p>}
    {item.dados?.baixa_documentada && <p>Pagamento em {display("data",item.dados.baixa_documentada.data)} · {item.dados.baixa_documentada.banco}</p>}
    {item.status==="pendente" ? <>
      <p>{item.dados?.baixa_documentada ? "Confirmar a criação do título e a baixa com os dados acima?" : ["excluir_financeiro","excluir_setor"].includes(item.acao) ? "Deseja confirmar esta exclusão?" : "Deseja integrar esta alteração ao banco?"}</p>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        <button type="button" style={{...button,background:"#2563eb",color:"white"}} disabled={!!busy} onClick={()=>decide(item.id,true)}>{busy===item.id?"Aguarde…" :["excluir_financeiro","excluir_setor"].includes(item.acao)?"Excluir":item.dados?.baixa_documentada?"Registrar e dar baixa":item.acao==="baixar_financeiro"?"Confirmar baixa":"Confirmar alteração"}</button>
        <button type="button" style={button} disabled={!!busy} onClick={()=>decide(item.id,false)}>{compact?"Não":"Não integrar"}</button>
      </div>
    </> : <div role="status">{item.status==="confirmada" ? (
      item.dados?.baixa_documentada && !item.baixaConcluida && !item.resultado?.baixa_concluida && !items.some(x=>x.dados?.origem_proposta===item.id && x.status==="confirmada")
        ? <><p>Título registrado. Confira se a baixa foi concluída.</p><button type="button" style={button} disabled={!!busy} onClick={()=>decide(item.id,true,true)}>Conferir e concluir baixa</button></>
        : <><span>{item.resultado?.excluido_em ? "Registro excluído ou cancelado." : "Alteração confirmada no banco."}</span>
          {!item.resultado?.excluido_em && !item.dados?.baixa_documentada && ["criar_financeiro","registrar_setor"].includes(item.acao) &&
            <div><button type="button" style={button} disabled={!!busy} onClick={()=>removeRecord(item.id)}>Excluir registro do banco</button></div>}</>
    ) : "Proposta cancelada. Nenhum registro foi alterado."}</div>}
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

export function AcaoContextual({requestId}) {
  const [items,setItems]=useState([]), [open,setOpen]=useState(false), [done,setDone]=useState("");
  const anchor=useRef(null), dialog=useRef(null);
  useEffect(()=>{
    let live=true;setItems([]);setDone("");setOpen(false);
    async function refresh(){
      if(!requestId)return;
      const {data,error}=await supabase.from("arthur_acoes_pendentes").select("id,acao,status,dados")
        .eq("request_id",requestId).order("criado_em");
      if(live&&!error)setItems(data||[]);
    }
    refresh();
    window.addEventListener("focus",refresh);
    return ()=>{live=false;window.removeEventListener("focus",refresh);};
  },[requestId]);
  useEffect(()=>{
    if(!open)return;
    function outside(e){if(!anchor.current?.contains(e.target) && !dialog.current?.contains(e.target))setOpen(false);}
    function key(e){if(e.key==="Escape"){setOpen(false);anchor.current?.querySelector("button")?.focus();}}
    document.addEventListener("pointerdown",outside);document.addEventListener("keydown",key);
    return ()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",key);};
  },[open]);
  const pending=items.filter(i=>i.status==="pendente");
  const deletion=pending.some(i=>["excluir_financeiro","excluir_setor"].includes(i.acao));
  if(!pending.length && !done)return null;
  return <div ref={anchor} className="context-action">
    {done ? <span role="status">{done==="confirmada"?"Alteração confirmada no banco.":"Proposta cancelada."}</span> :
      <button type="button" className="context-action-link" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>
        {deletion?"Revisar exclusão no banco de dados":pending.some(i=>i.acao==="baixar_financeiro"||i.dados?.baixa_documentada)?"Confirmar pagamento no banco de dados":"Lançar informação no banco de dados"}
      </button>}
    {open && createPortal(<section ref={dialog} className="context-action-balloon" role="dialog" aria-modal="true" aria-label="Confirmar alteração no banco">
      <div className="context-action-heading"><strong>{deletion?"Confirmar exclusão?":"Confirmar lançamento?"}</strong>
        <button type="button" aria-label="Fechar confirmação" onClick={()=>setOpen(false)}>×</button></div>
      <PropostasArthur requestId={requestId} compact onDecided={(status,id)=>{
        setItems(old=>old.map(i=>i.id===id?{...i,status}:i));
        if(pending.length===1){setDone(status);setOpen(false);}
      }}/>
    </section>,document.body)}
    <style jsx global>{`
      .context-action{position:relative;margin-top:12px;font-size:14px}
      .context-action-link{color:#4c9aff;font:inherit;font-weight:700;text-decoration:underline;text-underline-offset:3px;background:none;border:0;padding:0;cursor:pointer;text-align:left}
      .context-action-balloon{position:fixed;z-index:1000;top:50%;left:50%;transform:translate(-50%,-50%);width:min(420px,calc(100vw - 24px));max-height:85dvh;overflow:auto;box-sizing:border-box;background:#25272e;color:#f3f4f6;border:1px solid #7777;border-radius:14px;box-shadow:0 10px 30px #0004;padding:14px}
      html[data-theme="light"] .context-action-balloon{background:#fff;color:#24252b}
      .context-action-heading{display:flex;align-items:center;justify-content:space-between}
      .context-action-heading button{border:0;background:transparent;color:inherit;font-size:20px;cursor:pointer}
      @media(max-width:600px){.context-action-balloon{width:calc(100vw - 24px)}}
    `}</style>
  </div>;
}
