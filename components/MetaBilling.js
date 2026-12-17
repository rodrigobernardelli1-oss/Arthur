"use client";
import { useEffect, useState } from "react";
import s from "./MetaBilling.module.css";

const money=(v,currency)=>v==null?"Indisponível":Number(v).toLocaleString("pt-BR",{style:"currency",currency:currency || "BRL"});
function parse(v){if(!String(v).trim())return null;const n=Number(String(v).replace(",","."));return Number.isFinite(n)&&n>=0?n:null;}
export default function MetaBilling({account,currency,dailyEstimate,onRefresh}) {
  const [funds,setFunds]=useState(""),[days,setDays]=useState(7),[target,setTarget]=useState(""),[notice,setNotice]=useState("");
  const storageKey="arthur-meta-funds:"+String(account.id || "");
  useEffect(()=>{try{setFunds(localStorage.getItem(storageKey)||"");}catch{setFunds("");}},[storageKey]);
  function updateFunds(v){setFunds(v);try{localStorage.setItem(storageKey,v);}catch{}}
  const available=parse(funds), need=available==null?null:Math.max(0,dailyEstimate*days-available);
  const accountId=String(account.id || "").replace(/^act_/,"");
  const billingUrl="https://business.facebook.com/billing_hub/payment_settings/?asset_id="+encodeURIComponent(accountId);
  async function copy(){
    const n=parse(target);if(n==null || n<=0){setNotice("Informe um valor de recarga válido.");return;}
    try{await navigator.clipboard.writeText(n.toFixed(2).replace(".",","));setNotice("Valor copiado. Informe-o no faturamento da Meta.");}
    catch{setNotice("Não foi possível copiar. Informe o valor manualmente na Meta.");}
  }
  return <article className={s.card}>
    <div className={s.heading}><div><h3>Saldo e recargas</h3><p>Faturamento da conta Meta</p></div><button type="button" onClick={onRefresh}>↻ Atualizar</button></div>
    <div className={s.line}><span>Tipo de cobrança</span><strong>{account.is_prepay_account===true?"Pré-paga":account.is_prepay_account===false?"Pós-paga":"Indisponível"}</strong></div>
    <div className={s.line}><span>Valor de cobrança informado pela Meta</span><strong>{money(account.balance,currency)}</strong></div>
    {Number(account.spend_cap)>0 && account.amount_spent!=null && <div className={s.line}><span>Limite de gasto restante</span><strong>{money(Math.max(0,Number(account.spend_cap)-Number(account.amount_spent)),currency)}</strong></div>}
    {account.is_prepay_account===true && <>
      <label>Saldo pré-pago disponível · informado por você<input inputMode="decimal" value={funds} placeholder="Ex.: 250,00" onChange={e=>updateFunds(e.target.value)}/></label>
      <label>Planejar para<select value={days} onChange={e=>setDays(Number(e.target.value))}>{[3,7,15,30].map(d=><option key={d} value={d}>{d} dias</option>)}</select></label>
      <div className={s.line}><span>Recarga estimada</span><strong>{money(need,currency)}</strong></div>
      <p>A estimativa usa o orçamento diário ou a média de gasto. Confira o saldo na Meta.</p>
    </>}
    <div className={s.recarga}>
      <strong>Preparar pagamento</strong>
      <label>Valor desejado<input inputMode="decimal" value={target} placeholder="Ex.: 500,00" onChange={e=>setTarget(e.target.value)}/></label>
      <div className={s.buttons}><button type="button" onClick={copy}>Copiar valor</button><a href={billingUrl} target="_blank" rel="noopener noreferrer">Abrir faturamento Meta ↗</a></div>
      {notice && <p role="status">{notice}</p>}
      <p>Gere o Pix na Meta, se estiver disponível para sua conta. Após pagar, atualize os dados. A API pode levar algum tempo para refletir a cobrança.</p>
    </div>
    <p>O valor de cobrança da API pode representar dívida. A API consultada não confirma o saldo pré-pago disponível nem a liquidação de um Pix.</p>
  </article>;
}
