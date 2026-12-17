"use client";
import { useEffect, useMemo, useState } from "react";
import s from "./MetaFunnel.module.css";

const TYPES = {
  clicks:["link_click"], visits:["landing_page_view"], checkout:["offsite_conversion.fb_pixel_initiate_checkout","omni_initiated_checkout","initiate_checkout"],
  purchases:["purchase","omni_purchase","offsite_conversion.fb_pixel_purchase","onsite_conversion.purchase"]
};
function action(list, types) {
  for (const type of types) {
    const item=(list || []).find(x=>x.action_type===type);
    if (item && item.value !== undefined && Number.isFinite(Number(item.value))) return Number(item.value);
  }
  return null;
}
function sumAction(rows, types, field="actions") {
  const values=rows.map(r=>action(r[field],types)).filter(v=>v!==null);
  return values.length ? values.reduce((a,b)=>a+b,0) : null;
}
const num = v => v==null ? "—" : Number(v).toLocaleString("pt-BR",{maximumFractionDigits:2});
const pct = v => v==null ? "—" : num(v)+"%";
const money = (v,currency) => v==null ? "—" : Number(v).toLocaleString("pt-BR",{style:"currency",currency:currency || "BRL"});
const divide = (a,b) => a==null || b==null || b===0 ? null : a/b;
const parseCost = v => { if(v.trim()==="") return null; const n=Number(v.replace(",",".")); return Number.isFinite(n)&&n>=0?n:null; };

export default function MetaFunnel({ campaigns, account, currency }) {
  const [campaign,setCampaign]=useState("all");
  const [costs,setCosts]=useState({product:"",fees:"",refunds:"",other:""});
  const [showCosts,setShowCosts]=useState(false);
  const key="arthur-meta-costs:"+String(account?.id || "default");
  useEffect(()=>{
    try { const saved=localStorage.getItem(key); setCosts(saved ? {...{product:"",fees:"",refunds:"",other:""},...JSON.parse(saved)} : {product:"",fees:"",refunds:"",other:""}); }
    catch { setCosts({product:"",fees:"",refunds:"",other:""}); }
    setCampaign("all");
  },[key]);
  function changeCost(field,value) {
    const next={...costs,[field]:value}; setCosts(next);
    try { localStorage.setItem(key,JSON.stringify(next)); } catch {}
  }
  const rows=campaign==="all" ? campaigns : campaigns.filter(c=>String(c.id)===campaign);
  const metrics=useMemo(()=>{
    const spend=rows.reduce((a,r)=>a+Number(r.spend||0),0);
    const impressions=rows.reduce((a,r)=>a+Number(r.impressions||0),0);
    const clicks=rows.reduce((a,r)=>a+Number(r.clicks||0),0);
    return {spend,impressions,clicks,links:sumAction(rows,TYPES.clicks),visits:sumAction(rows,TYPES.visits),
      checkout:sumAction(rows,TYPES.checkout),purchases:sumAction(rows,TYPES.purchases),
      revenue:sumAction(rows,TYPES.purchases,"action_values")};
  },[rows]);
  const {spend,impressions,clicks,links,visits,checkout,purchases,revenue}=metrics;
  const costValues=Object.values(costs).map(parseCost);
  const hasCosts=costValues.every(v=>v!==null);
  const totalCosts=hasCosts ? costValues.reduce((a,b)=>a+b,0) : null;
  const profit=revenue===null || totalCosts===null ? null : revenue-spend-totalCosts;
  const roi=divide(profit,spend+(totalCosts || 0));
  const margin=divide(profit,revenue);
  const stages=[["Cliques no link",links],["Visitas à página",visits],["Checkout iniciado",checkout],["Compras",purchases]];
  const baseline=links && links>0 ? links : null;
  const max=Math.max(1,...stages.map(x=>x[1] || 0));
  const widths=stages.map(x=>x[1]==null?0:Math.max(0,Math.min(1,x[1]/max)));
  const heights=widths.map(w=>w ? 18+100*w : 0);
  const points=heights.map((h,i)=>({x:90+i*170,y:82-h/2,b:82+h/2}));
  const top=points.map((p,i)=>i===0?"M "+p.x+" "+p.y:" C "+(points[i-1].x+85)+" "+points[i-1].y+" "+(p.x-85)+" "+p.y+" "+p.x+" "+p.y).join("");
  const bottom=[...points].reverse().map((p,i)=>i===0?" L "+p.x+" "+p.b:" C "+(points[points.length-i].x-85)+" "+points[points.length-i].b+" "+(p.x+85)+" "+p.b+" "+p.x+" "+p.b).join("");
  const cards=[
    ["Investimento",money(spend,currency)],["Receita atribuída",money(revenue,currency)],
    ["ROAS",divide(revenue,spend)==null?"—":num(divide(revenue,spend))+"×"],
    ["CTR geral",pct(divide(clicks,impressions)==null?null:clicks/impressions*100)],
    ["Compras atribuídas",num(purchases)],["Custo por compra",money(divide(spend,purchases),currency)],
    ["Ticket médio atribuído",money(divide(revenue,purchases),currency)],["CPC geral",money(divide(spend,clicks),currency)],
    ["Lucro estimado",money(profit,currency)],["ROI estimado",pct(roi==null?null:roi*100)],
    ["Margem estimada",pct(margin==null?null:margin*100)],["Impressões",num(impressions)]
  ];
  return <section className={s.root}>
    <div className={s.header}><div><span className={s.eyebrow}>META ADS · VISÃO DE RESULTADOS</span><h3>Funil de conversão</h3></div>
      <label>Campanha<select value={campaign} onChange={e=>setCampaign(e.target.value)}><option value="all">Todas as campanhas</option>{campaigns.map(c=><option key={c.id} value={String(c.id)}>{c.name}</option>)}</select></label>
    </div>
    <div className={s.funnel}>
      <svg viewBox="0 0 690 164" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="arthur-funnel-gradient"><stop stopColor="#1269ff"/><stop offset=".55" stopColor="#6650db"/><stop offset="1" stopColor="#be397f"/></linearGradient></defs>
        <path d={top+bottom+" Z"} fill="url(#arthur-funnel-gradient)" opacity=".88"/>
      </svg>
      <div className={s.stages}>{stages.map(([label,value],i)=><div key={label} className={s.stage}><span>{label}</span><strong>{num(value)}</strong><small>{baseline && value!==null ? pct(value/baseline*100)+" dos cliques" : "Sem base de comparação"}</small></div>)}</div>
    </div>
    <p className={s.note}>Eventos atribuídos pela Meta. Um traço indica evento não informado. As etapas podem ter janelas de atribuição diferentes e não representam necessariamente a mesma pessoa.</p>
    <div className={s.cards}>{cards.map(([label,value])=><article key={label} className={s.card}><span>{label}</span><strong>{value}</strong></article>)}</div>
    <div className={s.costBox}>
      <button type="button" onClick={()=>setShowCosts(!showCosts)} aria-expanded={showCosts}>{showCosts?"▾":"▸"} Custos para estimar lucro e margem</button>
      {showCosts && <><p className={s.note}>Informe os totais do período e da campanha selecionados. Os valores são guardados neste navegador. Revise ao mudar o filtro. Use zero quando não houver custo.</p>
        <div className={s.costs}>{[["product","Custos de produto"],["fees","Taxas"],["refunds","Reembolsos"],["other","Outras despesas"]].map(([field,label])=><label key={field}>{label}<input inputMode="decimal" value={costs[field]} placeholder="0,00" onChange={e=>changeCost(field,e.target.value)}/></label>)}</div>
      </>}
      <p className={s.note}>Receita e compras são atribuídas pela Meta. Lucro, ROI e margem exigem custos informados. ROI = lucro ÷ investimento e custos. Vendas aprovadas e estornos reais exigem integração com a plataforma de vendas.</p>
    </div>
  </section>;
}
