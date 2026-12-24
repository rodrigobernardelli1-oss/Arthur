"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {supplierCategories} from "../lib/supplier-registry.mjs";
import { supabase } from "../lib/supabase";

const labels = {
  criar_financeiro: "Adicionar lançamento financeiro",
  baixar_financeiro: "Dar baixa no lançamento",
  registrar_setor: "Registrar no setor",
  atualizar_setor: "Atualizar registro do setor",
  excluir_financeiro: "Cancelar lançamento financeiro",
  excluir_setor: "Excluir registro do setor",
  salvar_padrao:"Salvar padrão",
  salvar_os_memoria:"🏭 Ordens de serviço na Memória",
  salvar_fornecedor:"🚚 Cadastro de fornecedor"
};
const fields = {setor:"Setor",referencia:"Referência",descricao:"Descrição",tipo:"Tipo",favorecido:"Favorecido",documento:"Documento",valor:"Valor",vencimento:"Vencimento",data:"Data",banco:"Banco",forma:"Forma",status:"Status",detalhes:"Detalhes",registro_id:"ID do registro",nome:"Nome",razao_social:"Razão social ou nome fantasia",cnpj:"CNPJ",categoria:"Categoria",escopo:"Escopo"};
function display(key, value) {
  if (key==="valor" && typeof value==="number") return value.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
  if (["data","vencimento"].includes(key) && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split("-").reverse().join("/");
  return String(value);
}
const box = {border:"1px solid #8886",borderRadius:12,padding:14,margin:"10px 0",fontSize:14};
const button = {border:"1px solid #8887",borderRadius:8,padding:"8px 12px",cursor:"pointer",font:"inherit"};
const supplierFields=["nome","razao_social","cnpj","categoria"];

async function verifyDecision(item,result){
  const table=result?.tabela;
  if(!table||!result?.id)throw new Error("A confirmação foi recebida, mas a releitura do registro ficou pendente.");
  if(item.acao==="salvar_os_memoria"&&Array.isArray(result.ids)){
    const {data,error}=await supabase.from(table).select("id").in("id",result.ids);
    if(error||data?.length!==result.ids.length)throw new Error("Não consegui reler todas as OS na Memória.");
    return;
  }
  const columns=table==="financeiro_lancamentos"?"id,status,valor": "id";
  const {data,error}=await supabase.from(table).select(columns).eq("id",result.id).maybeSingle();
  const removed=item.acao==="excluir_setor";
  if(error || (removed?!!data:!data) || (item.acao==="excluir_financeiro"&&data?.status!=="cancelado"))
    throw new Error("Não consegui conferir a alteração no banco. Use a mesma confirmação para tentar reler.");
  if(item.acao==="baixar_financeiro" && !["pago","recebido"].includes(data?.status))
    throw new Error("A baixa precisa de conferência. O movimento ainda não aparece liquidado.");
  if(item.acao==="baixar_financeiro" && result.parcial && result.titulo_id){
    const {data:title,error:titleError}=await supabase.from(table).select("valor").eq("id",result.titulo_id).maybeSingle();
    if(titleError || !title)throw new Error("Não consegui conferir o saldo do título após a baixa.");
  }
}

export function PropostasArthur({requestId, compact=false, onDecided, actionIds}) {
  const [items,setItems]=useState([]), [busy,setBusy]=useState(""), [error,setError]=useState("");
  const [editing,setEditing]=useState({});
  const deciding=useRef(false);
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
    if (deciding.current) return;
    deciding.current=true;
    setBusy(id); setError("");
    const item=items.find(x=>x.id===id);
    try {
      const payment=confirm && (item?.acao==="baixar_financeiro" || !!item?.dados?.baixa_documentada);
      const registry=["salvar_padrao","salvar_fornecedor"].includes(item?.acao);
      const rpc=item?.acao==="salvar_os_memoria"?"arthur_confirmar_os_memoria":registry ? "arthur_confirmar_cadastro" : payment ? (item?.acao==="baixar_financeiro" ? "arthur_confirmar_baixa_v2" : "arthur_confirmar_pagamento") :
        ["excluir_financeiro","excluir_setor"].includes(item?.acao) ? "arthur_decidir_exclusao" : "arthur_decidir_acao";
      const args=registry?{p_id:id,p_confirmar:confirm,p_edicao:editing[id]||{}}:
        payment?{p_id:id}:{p_id:id,p_confirmar:confirm};
      const {data,error}=await supabase.rpc(rpc,args);
      if (error) throw error;
      if (!data?.status) throw new Error("Não consegui confirmar a alteração.");
      if(confirm && data.status==="confirmada" && (registry || !item.dados?.baixa_documentada || data.resultado?.baixa_concluida)){
        await verifyDecision(item,data.resultado);
      }
      setItems(old=>old.map(x=>x.id===id?{...x,status:data.status,resultado:data.resultado,
        baixaConcluida:!!data.resultado?.baixa_concluida}:x));
      if (payment && data.status==="confirmada" && data.mensagem) {
        window.dispatchEvent(new CustomEvent("arthur:pagamento-confirmado", {
          detail:{requestId:data.request_id,originalRequestId:requestId,content:data.mensagem}
        }));
      }
      if(confirm && !payment && data.status==="confirmada"){
        const verb=["excluir_financeiro","excluir_setor"].includes(item?.acao)?"Exclusão confirmada":item.acao==="salvar_os_memoria"?"Registro de OS conferido na Memória":"Alteração confirmada";
        const detail=[item?.dados?.descricao,item?.dados?.referencia].filter(Boolean).join(" · ");
        window.dispatchEvent(new CustomEvent("arthur:acao-confirmada", {
          detail:{requestId:"acao:"+id,originalRequestId:requestId,content:"✅ "+verb+(detail?" · "+detail:"")+"."}
        }));
      }
      if(data.status!=="pendente") onDecided?.(data.status,id);
    } catch(e) {
      setError(e?.message || "Não foi possível concluir. Confira o financeiro antes de tentar novamente.");
    } finally { deciding.current=false;setBusy(""); }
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
  const visible=actionIds?items.filter(item=>actionIds.includes(item.id)):items;
  return visible.length ? <div>{visible.map(item=><div key={item.id} style={box}>
    <strong>{item.dados?.baixa_documentada ? "Registrar e dar baixa no financeiro" : labels[item.acao] || "Ação"}</strong>
    {item.acao==="salvar_fornecedor" && !item.dados.fornecedor_id && item.status==="pendente" && <button type="button" style={{...button,marginLeft:8}}
      aria-label={editing[item.id]?"Fechar edição de fornecedor":"Editar fornecedor"} title="Editar fornecedor"
      onClick={()=>setEditing(old=>({...old,[item.id]:old[item.id]?null:Object.fromEntries(supplierFields.map(k=>[k,item.dados[k]||""]))}))}>✏️</button>}
    {editing[item.id] && item.status==="pendente" && <div style={{display:"grid",gap:8,margin:"10px 0"}}>
      {supplierFields.map(k=><label key={k} style={{display:"grid",gap:3}}>{fields[k]}
        {k==="categoria"
          ? <select aria-label={fields[k]} value={editing[item.id][k]} onChange={e=>{const value=e.target.value;setEditing(old=>({...old,[item.id]:{...old[item.id],[k]:value}}));}}>
            <option value="">Selecione a categoria</option>{supplierCategories.map(c=><option key={c}>{c}</option>)}
          </select>
          : <input aria-label={fields[k]} value={editing[item.id][k]} inputMode={k==="cnpj"?"numeric":undefined} maxLength={k==="cnpj"?18:k==="nome"?120:160}
              onChange={e=>{const value=e.target.value;setEditing(old=>({...old,[item.id]:{...old[item.id],[k]:value}}));}}/>}
      </label>)}
    </div>}
    {item.acao==="salvar_os_memoria" && <ul style={{maxHeight:220,overflow:"auto"}}>{item.dados.ordens.map(order=><li key={order.numero}>
      <strong>{order.numero}</strong>{[order.cliente,order.descricao,order.entrega?display("data",order.entrega):null,
        order.valor!=null?display("valor",order.valor):null].filter(Boolean).map(value=>" · "+value).join("")}
    </li>)}</ul>}
    {item.acao==="salvar_padrao" && <details><summary>Revisar conteúdo do padrão</summary><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{item.dados.conteudo}</p></details>}
    <dl style={{margin:"8px 0"}}>{Object.entries(item.dados||{}).filter(([k,v])=>k!=="registro_id" && fields[k] && (!editing[item.id] || !supplierFields.includes(k)) && (supplierFields.includes(k) || (v!=="" && v!=null))).map(([k,v])=>
      <div key={k} style={{display:"flex",gap:8,flexWrap:"wrap"}}><dt style={{opacity:.75}}>{k==="data" && item.acao==="baixar_financeiro" ? "Data do pagamento" : fields[k]}</dt><dd style={{margin:0,overflowWrap:"anywhere"}}>{k==="status" && item.dados?.baixa_documentada ? "Pago após confirmação" : display(k,v||"A confirmar")}</dd></div>)}</dl>
    {item.dados?.parcial && <p>Baixa parcial · Valor pago {display("valor",item.dados.valor)}{item.dados.saldo_proposto!=null ? " · Saldo após baixa "+display("valor",item.dados.saldo_proposto) : ""}</p>}
    {item.dados?.data_assumida && <p>Data do pagamento sugerida. Confira antes de confirmar.</p>}
    {item.dados?.anexos?.length>0 && <p>Anexos · {item.dados.anexos.map(a=>a.nome).join(", ")}</p>}
    {item.dados?.baixa_documentada && <p>Pagamento em {display("data",item.dados.baixa_documentada.data)} · {item.dados.baixa_documentada.banco}</p>}
    {item.status==="pendente" ? <>
      <p>{item.dados?.baixa_documentada ? "Confirmar a criação do título e a baixa com os dados acima?" : ["excluir_financeiro","excluir_setor"].includes(item.acao) ? "Deseja confirmar esta exclusão?" : item.acao==="salvar_fornecedor" ? "Confira os dados do fornecedor antes de confirmar." : item.acao==="salvar_os_memoria"?"Confirme as OS acima para guardá-las na Memória.":"Deseja integrar esta alteração ao banco?"}</p>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        <button type="button" style={{...button,background:"#2563eb",color:"white"}} disabled={!!busy} onClick={()=>decide(item.id,true)}>{busy===item.id?"Aguarde…" :["excluir_financeiro","excluir_setor"].includes(item.acao)?"Excluir":item.dados?.baixa_documentada?"Registrar e dar baixa":item.acao==="baixar_financeiro"?"Confirmar baixa":item.acao==="salvar_padrao"?"Salvar padrão":item.acao==="salvar_os_memoria"?"Confirmar OS na Memória":item.acao==="salvar_fornecedor"?(item.dados.fornecedor_id?"Vincular fornecedor":"Salvar fornecedor"):"Confirmar alteração"}</button>
        <button type="button" style={button} disabled={!!busy} onClick={()=>decide(item.id,false)}>{compact?"Não":"Não integrar"}</button>
      </div>
    </> : <div role="status">{item.status==="confirmada" ? (
      item.dados?.baixa_documentada && !item.baixaConcluida && !item.resultado?.baixa_concluida && !items.some(x=>x.dados?.origem_proposta===item.id && x.status==="confirmada")
        ? <><p>Título registrado. Confira se a baixa foi concluída.</p><button type="button" style={button} disabled={!!busy} onClick={()=>decide(item.id,true)}>Conferir e concluir baixa</button></>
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
  const [items,setItems]=useState([]), [open,setOpen]=useState(""), [done,setDone]=useState("");
  const anchor=useRef(null), dialog=useRef(null);
  useEffect(()=>{
    let live=true;setItems([]);setDone("");setOpen("");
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
  const groups=[
    {id:"operacao",items:pending.filter(i=>!["salvar_fornecedor","salvar_padrao","salvar_os_memoria"].includes(i.acao))},
    {id:"os",items:pending.filter(i=>i.acao==="salvar_os_memoria"),label:"🏭 Guardar OS na Memória",title:"Confirmar registro de OS?"},
    {id:"padrao",items:pending.filter(i=>i.acao==="salvar_padrao"),label:"Salvar padrão para os próximos relatórios",title:"Confirmar padrão?"},
    {id:"novo",items:pending.filter(i=>i.acao==="salvar_fornecedor"&&!i.dados.fornecedor_id),label:"🚚 Identifiquei um novo fornecedor. Deseja salvar?",title:"🚚 Confirmar cadastro de fornecedor?"},
    {id:"vinculo",items:pending.filter(i=>i.acao==="salvar_fornecedor"&&i.dados.fornecedor_id),label:"🚚 Vincular ao cadastro de fornecedor",title:"🚚 Confirmar vínculo com fornecedor?"}
  ];
  const operation=groups[0];
  const deletion=operation.items.some(i=>["excluir_financeiro","excluir_setor"].includes(i.acao));
  operation.title=deletion?"Confirmar exclusão?":"Confirmar lançamento?";
  operation.label=deletion?"Revisar exclusão no banco de dados":operation.items.some(i=>i.acao==="baixar_financeiro"||i.dados?.baixa_documentada)?"Confirmar pagamento no banco de dados":"Lançar informação no banco de dados";
  const group=groups.find(g=>g.id===open);
  if(!pending.length && !done)return null;
  return <div ref={anchor} className="context-action">
    {done && <span role="status">{done==="confirmada"?"Alteração conferida no banco.":"Proposta cancelada."}</span>}
    {groups.filter(g=>g.items.length).map(g=><div key={g.id}>
      <button type="button" className="context-action-link" aria-expanded={open===g.id} onClick={()=>setOpen(open===g.id?"":g.id)}>{g.label}</button>
    </div>)}
    {group?.items.length>0 && createPortal(<section ref={dialog} className="context-action-balloon" role="dialog" aria-modal="true" aria-label={group.title}>
      <div className="context-action-heading"><strong>{group.title}</strong>
        <button type="button" aria-label="Fechar confirmação" onClick={()=>setOpen("")}>×</button></div>
      <PropostasArthur key={group.id} requestId={requestId} actionIds={group.items.map(i=>i.id)} compact onDecided={(status,id)=>{
        setItems(old=>old.map(i=>i.id===id?{...i,status}:i));
        setDone(status);
        if(group.items.length===1)setOpen("");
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
