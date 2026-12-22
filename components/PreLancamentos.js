"use client";
import {useCallback,useEffect,useState} from "react";
import {supabase} from "../lib/supabase";
import {AREAS,areaName,criarPreLancamento,preLink} from "../lib/pre-lancamentos";

const types=[["conta_pagar","Conta a pagar"],["conta_receber","Conta a receber"],["salario","Salário"],["retirada","Retirada"],["entrada_caixa","Entrada de caixa"],["saida_caixa","Saída de caixa"],["saldo_inicial","Saldo inicial"]];
const empty={tipo:"conta_pagar",descricao:"",favorecido:"",documento:"",valor:"",vencimento:"",banco:"",status:"",referencia:"",data:"",detalhes:""};
const input={width:"100%",padding:"10px",borderRadius:8,border:"1px solid #65718466",background:"transparent",color:"inherit",font:"inherit"};
const button={padding:"9px 14px",borderRadius:8,border:"1px solid #65718488",background:"transparent",color:"inherit",cursor:"pointer"};
const primary={...button,background:"#2563eb",color:"white",borderColor:"#2563eb"};
const money=v=>Number(v).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const date=v=>v&&/^\d{4}-\d\d-\d\d$/.test(v)?v.split("-").reverse().join("/"):v;
function areaOf(row){return row.acao.endsWith("_financeiro")?"financeiro":row.dados?.setor;}
function describe(row){
 const d=row.dados||{};
 return [d.favorecido,d.documento,d.valor!=null?money(d.valor):null,d.vencimento?"Vencimento "+date(d.vencimento):null,d.data?"Data "+date(d.data):null,d.banco,d.status,d.detalhes].filter(Boolean).join(" · ");
}
export default function PreLancamentos({initialArea,registro}){
 const valid=AREAS.some(([k])=>k===initialArea);
 const [area,setArea]=useState(valid?initialArea:"financeiro"),[filter,setFilter]=useState(valid?initialArea:"todos");
 const [form,setForm]=useState(empty),[rows,setRows]=useState([]),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[review,setReview]=useState(null);
 const [payment,setPayment]=useState(null);
 const load=useCallback(async()=>{
   const {data,error:e}=await supabase.from("arthur_acoes_pendentes").select("id,acao,dados,resumo,status,criado_em,resultado").order("criado_em",{ascending:false}).limit(200);
   if(e) setError("Não foi possível carregar os pré-lançamentos. "+e.message);
   else setRows(data||[]);
   setLoading(false);
 },[]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{
   if(!registro || !/^\d+$/.test(String(registro)))return;
   let active=true;
   supabase.from("financeiro_lancamentos").select("id,descricao,favorecido,valor,status,atualizado_em,conta_bancaria,tipo").eq("id",registro).single().then(({data,error:e})=>{
     if(!active)return;
     if(e||!data||!["aberto","confirmado"].includes(data.status)||!["conta_pagar","conta_receber","salario","retirada"].includes(data.tipo)){setError("Título não disponível para baixa. Confira no financeiro.");return;}
     setPayment(data);setArea("financeiro");setFilter("financeiro");
   });return()=>{active=false;};
 },[registro]);
 function field(key,value){setForm(old=>({...old,[key]:value}));}
 function clear(){setForm(empty);setPayment(null);}
 async function prepare(e){
   e.preventDefault();if(busy)return;
   setError("");setNotice("");let action,data;
   if(payment){
     if(!form.banco.trim()||!form.data){setError("Informe a conta e a data da movimentação.");return;}
     action="baixar_financeiro";data={registro_id:String(payment.id),descricao:payment.descricao,valor:Number(payment.valor),data:form.data,banco:form.banco.trim(),versao:payment.atualizado_em};
   } else if(area==="financeiro"){
     const value=Number(form.valor);
     if(!form.descricao.trim()||!Number.isFinite(value)||value<=0){setError("Informe descrição e valor maior que zero.");return;}
     action="criar_financeiro";data={tipo:form.tipo,descricao:form.descricao.trim(),favorecido:form.favorecido.trim(),documento:form.documento.trim(),valor:value,vencimento:form.vencimento,status:"aberto",banco:form.banco.trim(),detalhes:form.detalhes.trim()};
   } else {
     if(!form.referencia.trim()||!form.descricao.trim()){setError("Informe referência e descrição.");return;}
     action="registrar_setor";data={setor:area,referencia:form.referencia.trim(),descricao:form.descricao.trim(),status:form.status.trim(),data:form.data,detalhes:form.detalhes.trim()};
   }
   setBusy(true);
   try{
     await criarPreLancamento(action,data,data.descricao+(data.referencia?" · "+data.referencia:""));
     setNotice("Pré-lançamento preparado. Confira abaixo e confirme quando quiser gravar.");
     setFilter(area);clear();await load();
   }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 async function decide(row,confirm){
   if(busy)return;
   setBusy(true);setError("");setNotice("");
   try{
     const {data,error:e}=await supabase.rpc("arthur_decidir_acao",{p_id:row.id,p_confirmar:confirm});
     if(e)throw e;
     setNotice(data?.status==="confirmada"?"Lançamento confirmado e gravado.":"Pré-lançamento cancelado.");
     setReview(null);await load();
   }catch(e){setError(e.message||"Não foi possível concluir.");}finally{setBusy(false);}
 }
 const visible=rows.filter(r=>filter==="todos"||areaOf(r)===filter);
 const pending=visible.filter(r=>r.status==="pendente"),history=visible.filter(r=>r.status!=="pendente");
 const label=(name,key,props={})=><label style={{display:"grid",gap:5}}>{name}<input style={input} value={form[key]} onChange={e=>field(key,e.target.value)} {...props}/></label>;
 return <div style={{display:"grid",gap:18,maxWidth:1050}}>
   {error&&<p role="alert" style={{color:"#ef7777"}}>{error}</p>}
   {notice&&<p role="status">{notice}</p>}
   <section style={{border:"1px solid #65718466",borderRadius:14,padding:18}}>
    <h3 style={{marginTop:0}}>{payment?"Preparar baixa":"Criar pré-lançamento"}</h3>
    <p style={{opacity:.75}}>Nada é lançado no módulo até você clicar em Confirmar lançamento.</p>
    <form onSubmit={prepare} style={{display:"grid",gap:12}}>
     {!payment&&<label style={{display:"grid",gap:5}}>Módulo<select style={input} value={area} onChange={e=>{setArea(e.target.value);clear();}}>{AREAS.map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>}
     {payment?<><strong>{payment.descricao} · {money(payment.valor)}</strong>{label("Data da movimentação","data",{type:"date",required:true})}{label("Banco / conta","banco",{required:true})}</>:area==="financeiro"?<>
       <label style={{display:"grid",gap:5}}>Tipo<select style={input} value={form.tipo} onChange={e=>field("tipo",e.target.value)}>{types.map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
       {label("Descrição","descricao",{required:true})}{label("Favorecido / cliente","favorecido")}{label("Documento / parcela","documento")}{label("Valor (R$)","valor",{type:"number",min:"0.01",step:"0.01",required:true})}{label("Vencimento","vencimento",{type:"date"})}{label("Banco / conta","banco")}
     </>:<>{label("Referência / OS / veículo","referencia",{required:true})}{label("Descrição","descricao",{required:true})}{label("Status","status")}{label("Data de referência","data",{type:"date"})}</>}
     {!payment&&<label style={{display:"grid",gap:5}}>Detalhes<textarea style={input} value={form.detalhes} onChange={e=>field("detalhes",e.target.value)} rows={3}/></label>}
     <div style={{display:"flex",gap:8}}><button style={primary} disabled={busy}>Preparar para conferência</button>{payment&&<button type="button" style={button} onClick={clear}>Cancelar baixa</button>}</div>
    </form>
   </section>
   <section>
    <h3>Para confirmar</h3>
    <label style={{display:"grid",gap:5,maxWidth:340}}>Filtrar módulo<select style={input} value={filter} onChange={e=>setFilter(e.target.value)}><option value="todos">Todos os módulos</option>{AREAS.map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
    {loading?<p>Carregando…</p>:!pending.length?<p>Nenhum pré-lançamento pendente neste filtro.</p>:pending.map(r=><article key={r.id} style={{border:"1px solid #65718466",borderRadius:12,padding:14,marginTop:12}}>
      <small>{areaName(areaOf(r))} · {new Date(r.criado_em).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})}</small>
      <h4 style={{margin:"7px 0"}}>{r.resumo}</h4><p>{describe(r)}</p>
      {r.dados?.referencia&&<p>Referência · {r.dados.referencia}</p>}
      {review===r.id?<div><p>Confirma esta alteração no módulo?</p><button style={primary} disabled={busy} onClick={()=>void decide(r,true)}>Confirmar lançamento</button> <button style={button} disabled={busy} onClick={()=>setReview(null)}>Voltar</button></div>:<><button style={primary} disabled={busy} onClick={()=>setReview(r.id)}>Conferir e confirmar</button> <button style={button} disabled={busy} onClick={()=>void decide(r,false)}>Cancelar</button></>}
    </article>)}
    {history.length>0&&<details style={{marginTop:16}}><summary>Histórico de decisões ({history.length})</summary>{history.map(r=><p key={r.id}>{r.status==="confirmada"?"✅":"✕"} {r.resumo} · {r.status}</p>)}</details>}
   </section>
 </div>;
}
