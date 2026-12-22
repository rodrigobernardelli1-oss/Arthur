"use client";
import {useCallback,useEffect,useState} from "react";
import {supabase as db} from "../lib/supabase";
import {criarPreLancamento} from "../lib/pre-lancamentos";
const today=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;};
const money=v=>Number(v).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const date=v=>v?.split("-").reverse().join("/")||"—";
const closed=s=>["pago","paga","pago (informado)","quitado","quitada","cancelado","cancelada","recebido"].includes(String(s||"").toLowerCase());
const table=r=>r.source==="financeiro"?"financeiro_lancamentos":"contas_pagar";
const btn={padding:"6px 10px",border:"1px solid #8886",borderRadius:8,background:"transparent",color:"inherit",cursor:"pointer"};
export default function BoletoAcoes({items=[]}){
 const [states,setStates]=useState({}),[selected,setSelected]=useState(null),[day,setDay]=useState(today),[bank,setBank]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  const groups=new Map();
  for(const r of items){const t=table(r);if(!groups.has(t))groups.set(t,[]);groups.get(t).push(r.id);}
  const next={};
  for(const [t,ids] of groups){
   for(let i=0;i<ids.length;i+=100){
    const {data,error}=await db.from(t).select(t==="financeiro_lancamentos"?"id,status,valor,descricao,atualizado_em":"id,status,valor,fornecedor").in("id",ids.slice(i,i+100));
    if(!error)for(const r of data||[])next[t+":"+r.id]=r;
   }
  }
  setStates(next);
 },[items]);
 useEffect(()=>{void load();const refresh=()=>{if(!document.hidden)void load();};window.addEventListener("focus",refresh);document.addEventListener("visibilitychange",refresh);return()=>{window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};},[load]);
 async function confirm(){
  if(!selected||busy||!day)return;setBusy(true);setNotice("");
  try{
   const t=table(selected);
   const {data:r,error}=await db.from(t).select(t==="financeiro_lancamentos"?"id,status,valor,descricao,atualizado_em":"id,status,valor,fornecedor").eq("id",selected.id).single();
   if(error||!r)throw new Error("Não foi possível conferir o título atual.");
   if(Number(r.valor)!==Number(selected.valor))throw new Error("O valor do título mudou. Confira no financeiro antes de baixar.");
   if(["cancelado","cancelada"].includes(String(r.status).toLowerCase()))throw new Error("Este título foi cancelado. Confira no financeiro.");
   if(!closed(r.status)){
    if(t==="financeiro_lancamentos"){
     const id=await criarPreLancamento("baixar_financeiro",{registro_id:String(r.id),descricao:r.descricao,valor:Number(r.valor),data:day,banco:bank.trim(),versao:r.atualizado_em},"Baixa · "+selected.fornecedor);
     const {data,error:e}=await db.rpc("arthur_decidir_acao",{p_id:id,p_confirmar:true});
     if(e||data?.status!=="confirmada")throw new Error(e?.message||"A baixa não foi confirmada.");
    }else{
     const {data,error:e}=await db.from(t).update({status:"pago"}).eq("id",r.id).eq("status",r.status).select("id");
     if(e||!data?.length)throw new Error(e?.message||"O título mudou. Confira no financeiro.");
    }
   }
   setNotice("✅ Pagamento registrado ou já baixado.");setSelected(null);await load();
  }catch(e){setNotice(e.message||"Não foi possível registrar a baixa.");}finally{setBusy(false);}
 }
 if(!items.length)return null;
 return <div style={{display:"grid",gap:8,margin:"12px 0",whiteSpace:"normal"}}>
  {items.map(r=>{
   const current=states[table(r)+":"+r.id],paid=current&&closed(current.status);
   return <div key={r.source+":"+r.id} style={{border:"1px solid #8884",borderRadius:9,padding:10}}>
    <strong>{r.fornecedor}</strong> · {money(r.valor)} · {date(r.vencimento)}
    <div style={{fontSize:12,opacity:.75}}>{r.documento?"Documento "+r.documento:"Documento não informado"} · {paid?"✅ "+current.status:current?"Em aberto":"Conferindo situação"}</div>
    {current&&!paid&&<button style={btn} disabled={busy} onClick={()=>{setSelected(r);setDay(today());setBank("");setNotice("");}}>Boleto pago</button>}
   </div>;
  })}
  {selected&&<div role="dialog" aria-label="Confirmar pagamento" style={{border:"1px solid #8886",borderRadius:10,padding:12,display:"grid",gap:8}}>
   <strong>Confirmar baixa de {selected.fornecedor}?</strong>
   <label>Data do pagamento <input type="date" value={day} onChange={e=>setDay(e.target.value)}/></label>
   <label>Banco / conta (opcional) <input value={bank} onChange={e=>setBank(e.target.value)}/></label>
   <div><button style={btn} disabled={busy||!day} onClick={()=>void confirm()}>Confirmar pagamento</button> <button style={btn} disabled={busy} onClick={()=>setSelected(null)}>Cancelar</button></div>
  </div>}
  {notice&&<div role="status">{notice}</div>}
 </div>;
}
