"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import s from "./MetaManager.module.css";

const levels=[["campaign","Campanhas"],["adset","Conjuntos"],["ad","Anúncios"]];
const purchaseTypes=["purchase","omni_purchase","offsite_conversion.fb_pixel_purchase","onsite_conversion.purchase"];
const checkoutTypes=["offsite_conversion.fb_pixel_initiate_checkout","omni_initiated_checkout","initiate_checkout"];
function eventValue(list,types) {
  for(const t of types) {const x=(list || []).find(a=>a.action_type===t);if(x && Number.isFinite(Number(x.value))) return Number(x.value);}
  return null;
}
const num=v=>v==null?"—":Number(v).toLocaleString("pt-BR",{maximumFractionDigits:2});
const pct=v=>v==null?"—":num(v)+"%";
const cash=(v,c)=>v==null?"—":Number(v).toLocaleString("pt-BR",{style:"currency",currency:c || "BRL"});
const ratio=(a,b)=>a==null || b==null || !b?null:a/b;
const minor=v=>v==null?null:Number(v)/100;
const parse=v=>{if(!String(v).trim())return null;const n=Number(String(v).replace(",","."));return Number.isFinite(n)&&n>=0?n:null;};
async function authHeaders() {
  const {data}=await supabase.auth.getSession();
  if(!data?.session?.access_token) throw new Error("Entre novamente no Arthur.");
  return {Authorization:"Bearer "+data.session.access_token};
}
export default function MetaManager({range,since,until,refreshKey,onChanged}) {
  const [level,setLevel]=useState("campaign"),[rows,setRows]=useState([]),[currency,setCurrency]=useState("BRL");
  const [canManage,setCanManage]=useState(false),[userId,setUserId]=useState("");
  const [query,setQuery]=useState(""),[status,setStatus]=useState("all"),[parent,setParent]=useState("all");
  const [loading,setLoading]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const [modal,setModal]=useState(null),[amount,setAmount]=useState(""),[budgetType,setBudgetType]=useState("daily_budget");
  const [costForm,setCostForm]=useState({product:"",fees:"",other:""}),[costs,setCosts]=useState({});
  const [saving,setSaving]=useState(false),[revision,setRevision]=useState(0);
  const dialog=useRef(null);
  const period=range==="custom"?since+"_"+until:range;
  useEffect(()=>{
    try {setCosts(JSON.parse(localStorage.getItem("arthur-meta-row-costs") || "{}"));} catch {setCosts({});}
  },[]);
  useEffect(()=>{
    let live=true;
    if(range==="custom" && (!since || !until || since>until)) {setError("Selecione um período válido.");return;}
    setLoading(true);setError("");
    const params=new URLSearchParams({level,range,...(range==="custom"?{since,until}:{})});
    (async()=>{try {
      const response=await fetch("/api/meta-gestao?"+params,{headers:await authHeaders(),cache:"no-store"});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error || "Falha ao consultar a Meta.");
      if(live){setRows(data.rows || []);setCurrency(data.currency || "BRL");setCanManage(data.canManage);setUserId(data.userId || "");}
    } catch(e){if(live){setError(e.message);setRows([]);setCanManage(false);}}
    finally{if(live)setLoading(false);}})();
    return ()=>{live=false;};
  },[level,range,since,until,refreshKey,revision]);
  useEffect(()=>{if(modal && dialog.current && !dialog.current.open)dialog.current.showModal();},[modal]);
  function changeLevel(next){setLevel(next);setParent("all");setQuery("");setStatus("all");setRows([]);setNotice("");}
  const costKey=r=>String(r.id)+":"+period;
  function openStatus(r){setModal({kind:"status",row:r,value:r.status==="ACTIVE"?"PAUSED":"ACTIVE"});}
  function openBudget(r){
    const type=Number(r.daily_budget)>0?"daily_budget":"lifetime_budget";
    setBudgetType(type);setAmount(String(minor(r[type]) ?? "").replace(".",","));
    setModal({kind:"budget",row:r});
  }
  function openCosts(r){setCostForm(costs[costKey(r)] || {product:"",fees:"",other:""});setModal({kind:"costs",row:r});}
  function close(){dialog.current?.close();setModal(null);}
  async function save(){
    if(!modal || saving)return;
    if(modal.kind==="costs") {
      if(Object.values(costForm).some(v=>parse(v)==null)){setNotice("Informe todos os custos, usando zero quando aplicável.");return;}
      const next={...costs,[costKey(modal.row)]:costForm};setCosts(next);
      try{localStorage.setItem("arthur-meta-row-costs",JSON.stringify(next));}catch{}
      close();setNotice("Custos locais atualizados.");return;
    }
    let body;
    if(modal.kind==="status") body={level,id:modal.row.id,action:"status",value:modal.value,expected:modal.row.status};
    else {
      const n=parse(amount), cents=n==null?0:Math.round(n*100);
      if(!Number.isSafeInteger(cents)||cents<=0){setNotice("Informe um orçamento maior que zero.");return;}
      body={level,id:modal.row.id,action:"budget",budgetType,value:cents,expected:String(modal.row[budgetType])};
    }
    setSaving(true);setNotice("");
    try {
      const response=await fetch("/api/meta-gestao",{method:"POST",headers:{...await authHeaders(),"Content-Type":"application/json"},body:JSON.stringify(body)});
      const result=await response.json();
      if(!response.ok || !result.success)throw new Error(result.error || "A Meta não confirmou a alteração.");
      close();setNotice("Alteração confirmada pela Meta.");setRevision(x=>x+1);onChanged?.();
    } catch(e){setNotice(e.message);setRevision(x=>x+1);}
    finally{setSaving(false);}
  }
  const parents=[...new Map(rows.filter(r=>r.campaign_id).map(r=>[String(r.campaign_id),r.insight?.campaign_name || String(r.campaign_id)])).entries()];
  const filtered=rows.filter(r=>String(r.name || "").toLowerCase().includes(query.toLowerCase()) &&
    (status==="all" || r.status===status) && (parent==="all" || String(r.campaign_id)===parent));
  function metrics(r){
    const i=r.insight || {}, spend=i.spend==null?null:Number(i.spend), sales=eventValue(i.actions,purchaseTypes);
    const revenue=eventValue(i.action_values,purchaseTypes), ic=eventValue(i.actions,checkoutTypes);
    const saved=costs[costKey(r)], vals=saved?Object.values(saved).map(parse):[];
    const extra=vals.length===3 && vals.every(v=>v!=null)?vals.reduce((a,b)=>a+b,0):null;
    const profit=revenue==null || spend==null || extra==null?null:revenue-spend-extra;
    return [num(sales),cash(ratio(spend,sales),currency),cash(spend,currency),cash(revenue,currency),cash(profit,currency),
      ratio(revenue,spend)==null?"—":num(ratio(revenue,spend))+"×",pct(ratio(profit,revenue)==null?null:ratio(profit,revenue)*100),
      pct(ratio(profit,spend==null || extra==null?null:spend+extra)==null?null:ratio(profit,spend+extra)*100),
      num(ic),cash(ratio(spend,ic),currency),cash(i.cpc==null?null:Number(i.cpc),currency),pct(i.ctr==null?null:Number(i.ctr)),
      cash(i.cpm==null?null:Number(i.cpm),currency),num(i.impressions),num(i.clicks),num(i.frequency)];
  }
  const headers=["Vendas","CPA","Gastos","Faturamento","Lucro","ROAS","Margem","ROI","IC","Custo/IC","CPC","CTR","CPM","Impressões","Cliques","Frequência"];
  return <section className={s.root}>
    <div className={s.tabs} role="tablist" aria-label="Nível do gerenciador">{levels.map(([v,label])=><button type="button" role="tab" aria-selected={level===v} className={level===v?s.selected:""} key={v} onClick={()=>changeLevel(v)}>{label}</button>)}</div>
    <div className={s.filters}>
      <label>Nome<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Filtrar por nome"/></label>
      <label>Status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="all">Todos</option><option value="ACTIVE">Ativos</option><option value="PAUSED">Pausados</option></select></label>
      {level!=="campaign" && <label>Campanha<select value={parent} onChange={e=>setParent(e.target.value)}><option value="all">Todas</option>{parents.map(([id,name])=><option value={id} key={id}>{name}</option>)}</select></label>}
      <button type="button" onClick={()=>setRevision(x=>x+1)} disabled={loading}>↻ Atualizar</button>
    </div>
    {!canManage && userId && <p className={s.note}>Gestão desabilitada para esta conta. Para liberar, inclua seu ID Supabase em META_MANAGEMENT_USER_IDS na Vercel. Seu ID é {userId}.</p>}
    {error && <p role="alert" className={s.error}>{error}</p>}
    {notice && !modal && <p role="status" className={s.note}>{notice}</p>}
    {loading && <p className={s.note}>Atualizando dados da Meta…</p>}
    <div className={s.scroll}><table><thead><tr>{["Status",levels.find(x=>x[0]===level)[1],"Orçamento","Custos",...headers].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{filtered.map(r=>{
        const daily=Number(r.daily_budget)>0, lifetime=Number(r.lifetime_budget)>0, editable=level!=="ad" && (daily || lifetime);
        return <tr key={r.id}><td><button type="button" className={s.toggle} role="switch" aria-checked={r.status==="ACTIVE"} aria-label={"Status de "+r.name} disabled={!canManage || !["ACTIVE","PAUSED"].includes(r.status)} onClick={()=>openStatus(r)}><span/></button></td>
          <td className={s.name}><strong>{r.name}</strong><small>{r.effective_status || r.status} · {r.id}</small></td>
          <td>{editable?<button className={s.link} disabled={!canManage || currency!=="BRL"} onClick={()=>openBudget(r)}>{cash(minor(daily?r.daily_budget:r.lifetime_budget),currency)} {daily?"/ dia":"/ total"} ✎</button>:"Na campanha/conjunto"}</td>
          <td><button className={s.link} onClick={()=>openCosts(r)}>{costs[costKey(r)]?"Editar":"Informar"}</button></td>
          {metrics(r).map((v,i)=><td key={headers[i]}>{v}</td>)}</tr>;
      })}{!filtered.length && !loading && <tr><td colSpan={headers.length+4}>Nenhum item encontrado.</td></tr>}</tbody></table></div>
    <p className={s.note}>Vendas e receita atribuídas pela Meta. IC = checkout iniciado. Lucro, margem e ROI exigem custos informados para cada item e período. Frequência = impressões ÷ alcance.</p>
    <dialog ref={dialog} className={s.dialog} onCancel={()=>setModal(null)} onClose={()=>setModal(null)}>
      {modal && <><h3>{modal.kind==="status"?(modal.value==="ACTIVE"?"Ativar item":"Pausar item"):modal.kind==="budget"?"Alterar orçamento":"Custos do item"}</h3>
        <p>{modal.row.name}</p>
        {modal.kind==="status" && <p>A alteração será enviada à Meta e pode afetar a entrega dos anúncios.</p>}
        {modal.kind==="budget" && <><label>Tipo<select value={budgetType} onChange={e=>{setBudgetType(e.target.value);setAmount(String(minor(modal.row[e.target.value]) ?? "").replace(".",","));}}>{Number(modal.row.daily_budget)>0 && <option value="daily_budget">Diário</option>}{Number(modal.row.lifetime_budget)>0 && <option value="lifetime_budget">Total</option>}</select></label>
          <label>Novo valor em R$<input inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label></>}
        {modal.kind==="costs" && <><p>Valores locais para este período. Informe zero quando aplicável.</p>{[["product","Produto"],["fees","Taxas"],["other","Outros custos e reembolsos"]].map(([k,l])=><label key={k}>{l}<input inputMode="decimal" value={costForm[k]} onChange={e=>setCostForm({...costForm,[k]:e.target.value})}/></label>)}</>}
        {notice && <p role="alert" className={s.error}>{notice}</p>}
        <div className={s.actions}><button type="button" onClick={close} disabled={saving}>Cancelar</button><button type="button" onClick={save} disabled={saving}>{saving?"Salvando…":modal.kind==="costs"?"Salvar custos":"Confirmar na Meta"}</button></div></>}
    </dialog>
  </section>;
}
