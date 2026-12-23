"use client";
import { useEffect, useRef, useState } from "react";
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
  // A confirmação abrange a inclusão e a baixa. As duas operações usam o RPC
  // existente; se a segunda falhar, o título permanece aberto e pode ser concluído.
  async function completeDocumented(item, result) {
    const payment=item.dados.baixa_documentada;
    const id=result?.id;
    if (!id) throw new Error("O lançamento foi confirmado sem ID retornado. Confira o financeiro.");
    const {data:row,error:readError}=await supabase.from("financeiro_lancamentos")
      .select("id,descricao,valor,status,atualizado_em").eq("id",id).single();
    if (readError || !row) throw new Error("O título foi criado. Não foi possível conferir a baixa.");
    if (row.status==="pago") { setItems(old=>old.map(x=>x.id===item.id?{...x,baixaConcluida:true}:x)); return; }
    if (!["aberto","confirmado"].includes(row.status)) throw new Error("O status do título mudou. Confira o financeiro.");
    const {data:auth,error:authError}=await supabase.auth.getUser();
    if (authError || !auth?.user) throw new Error("O título foi criado. Entre novamente para concluir a baixa.");
    // ID determinístico para recuperar uma tentativa interrompida.
    const bytes=new TextEncoder().encode(item.id+":baixa");
    const hash=[...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(b=>b.toString(16).padStart(2,"0")).join("").slice(0,32);
    const childId=hash.slice(0,8)+"-"+hash.slice(8,12)+"-4"+hash.slice(13,16)+"-a"+hash.slice(17,20)+"-"+hash.slice(20,32);
    const data={registro_id:String(id),descricao:row.descricao,valor:Number(row.valor),data:payment.data,
      banco:payment.banco,versao:row.atualizado_em,origem_proposta:item.id};
    const {error:insertError}=await supabase.from("arthur_acoes_pendentes").insert({
      id:childId,usuario_id:auth.user.id,request_id:requestId,acao:"baixar_financeiro",dados:data,
      resumo:"Baixa documentada · "+row.descricao
    });
    if (insertError && insertError.code!=="23505") throw new Error("O título foi criado, mas não consegui preparar a baixa. Confira o financeiro.");
    const {data:decision,error:decisionError}=await supabase.rpc("arthur_decidir_acao",{p_id:childId,p_confirmar:true});
    if (decisionError || decision?.status!=="confirmada") throw new Error("O título foi criado. A baixa ainda precisa ser conferida. "+(decisionError?.message||""));
    setItems(old=>[...old.filter(x=>x.id!==childId).map(x=>x.id===item.id?{...x,baixaConcluida:true}:x),{id:childId,acao:"baixar_financeiro",dados:data,status:"confirmada",resultado:decision.resultado}]);
  }
  async function decide(id, confirm, resume=false) {
    if (busy) return;
    setBusy(id); setError("");
    const item=items.find(x=>x.id===id);
    try {
      let decision;
      if (resume) decision={status:item.status,resultado:item.resultado};
      else {
        const rpc=["excluir_financeiro","excluir_setor"].includes(item?.acao)?"arthur_decidir_exclusao":"arthur_decidir_acao";
        const {data,error}=await supabase.rpc(rpc,{p_id:id,p_confirmar:confirm});
        if (error) throw error;
        decision=data;
        if (data?.status) setItems(old=>old.map(x=>x.id===id?{...x,status:data.status,resultado:data.resultado}:x));
      }
      if (confirm && decision?.status==="confirmada" && item?.dados?.baixa_documentada) {
        await completeDocumented(item,decision.resultado);
      }
      if(decision?.status && decision.status!=="pendente") onDecided?.(decision.status,id);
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
    <dl style={{margin:"8px 0"}}>{Object.entries(item.dados||{}).filter(([k,v])=>fields[k] && v!=="" && v!=null).map(([k,v])=>
      <div key={k} style={{display:"flex",gap:8,flexWrap:"wrap"}}><dt style={{opacity:.75}}>{fields[k]}</dt><dd style={{margin:0,overflowWrap:"anywhere"}}>{display(k,v)}</dd></div>)}</dl>
    {item.dados?.baixa_documentada && <p>Pagamento em {display("data",item.dados.baixa_documentada.data)} · {item.dados.baixa_documentada.banco}</p>}
    {item.status==="pendente" ? <>
      <p>{item.dados?.baixa_documentada ? "Confirmar a criação do título e a baixa com os dados acima?" : ["excluir_financeiro","excluir_setor"].includes(item.acao) ? "Deseja confirmar esta exclusão?" : "Deseja integrar esta alteração ao banco?"}</p>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        <button type="button" style={{...button,background:"#2563eb",color:"white"}} disabled={!!busy} onClick={()=>decide(item.id,true)}>{busy===item.id?"Aguarde…" :["excluir_financeiro","excluir_setor"].includes(item.acao)?"Excluir":compact?"Lançar":item.dados?.baixa_documentada?"Registrar e dar baixa":"Confirmar alteração"}</button>
        <button type="button" style={button} disabled={!!busy} onClick={()=>decide(item.id,false)}>{compact?"Não":"Não integrar"}</button>
      </div>
    </> : <div role="status">{item.status==="confirmada" ? (
      item.dados?.baixa_documentada && !item.baixaConcluida && !items.some(x=>x.dados?.origem_proposta===item.id && x.status==="confirmada")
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
  const anchor=useRef(null);
  useEffect(()=>{
    let live=true;setItems([]);setDone("");setOpen(false);
    if(requestId) supabase.from("arthur_acoes_pendentes").select("id,acao,status,dados")
      .eq("request_id",requestId).order("criado_em").then(({data,error})=>{if(live&&!error)setItems(data||[]);});
    return ()=>{live=false;};
  },[requestId]);
  useEffect(()=>{
    if(!open)return;
    function outside(e){if(!anchor.current?.contains(e.target))setOpen(false);}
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
        {deletion?"Revisar exclusão no banco de dados":"Lançar informação no banco de dados"}
      </button>}
    {open && <section className="context-action-balloon" role="dialog" aria-label="Confirmar alteração no banco">
      <div className="context-action-heading"><strong>{deletion?"Confirmar exclusão?":"Confirmar lançamento?"}</strong>
        <button type="button" aria-label="Fechar confirmação" onClick={()=>setOpen(false)}>×</button></div>
      <PropostasArthur requestId={requestId} compact onDecided={(status,id)=>{
        setItems(old=>old.map(i=>i.id===id?{...i,status}:i));
        if(pending.length===1){setDone(status);setOpen(false);}
      }}/>
    </section>}
    <style jsx global>{`
      .context-action{position:relative;margin-top:12px;font-size:14px}
      .context-action-link{color:#4c9aff;font:inherit;font-weight:700;text-decoration:underline;text-underline-offset:3px;background:none;border:0;padding:0;cursor:pointer;text-align:left}
      .context-action-balloon{position:absolute;z-index:50;top:calc(100% + 7px);left:0;width:min(390px,100%);box-sizing:border-box;background:#25272e;color:#f3f4f6;border:1px solid #7777;border-radius:14px;box-shadow:0 10px 30px #0004;padding:14px}
      html[data-theme="light"] .context-action-balloon{background:#fff;color:#24252b}
      .context-action-heading{display:flex;align-items:center;justify-content:space-between}
      .context-action-heading button{border:0;background:transparent;color:inherit;font-size:20px;cursor:pointer}
      @media(max-width:600px){.context-action-balloon{position:relative;top:auto;margin-top:8px;width:100%}}
    `}</style>
  </div>;
}
