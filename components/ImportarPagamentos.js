"use client";
import { useState } from "react";
import { supabase } from "../lib/supabase";
function fields(line) {
  const out=[];let v="",q=false;
  for (let i=0;i<line.length;i++) {
    const c=line[i];
    if(c==='"') {if(q&&line[i+1]==='"'){v+='"';i++;}else q=!q;}
    else if(c===";"&&!q){out.push(v.trim());v="";}else v+=c;
  }
  if(q) throw new Error("Aspas incompletas no CSV.");
  return [...out,v.trim()];
}
function norm(s){return s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();}
function date(s) {
  const m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s||"");
  const iso=m?m[3]+"-"+m[2]+"-"+m[1]:s;
  const d=new Date(iso+"T12:00:00Z");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(iso||"")||Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==iso) throw new Error("Vencimento inválido.");
  return iso;
}
function parse(text) {
  const lines=text.replace(/^\uFEFF/,"").split(/\r?\n/).filter(l=>l.trim());
  const headers=fields(lines.shift()||"").map(norm);
  const required=["fornecedor","documento","vencimento","valor","status"];
  if(!required.every(h=>headers.includes(h))) throw new Error("Use as colunas fornecedor;documento;vencimento;valor;status.");
  if(lines.length>1000) throw new Error("Importe até 1.000 linhas por vez.");
  return lines.map((l,i)=>{
    const f=fields(l),get=h=>f[headers.indexOf(h)]||"";
    const fornecedor=get("fornecedor"),documento=get("documento"),status=norm(get("status"));
    let raw=get("valor").replace(/^R\$\s*/,"");
    if(raw.includes(",")) raw=raw.replace(/\./g,"").replace(",",".");
    const valor=Number(raw);
    if(!fornecedor||!documento||!raw||!/^\d+(\.\d{1,2})?$/.test(raw)||!(valor>0)||
       !["aberto","confirmado","pago","cancelado"].includes(status)) throw new Error("Confira fornecedor, documento, valor e status na linha "+(i+2)+".");
    return {fornecedor,documento,vencimento:date(get("vencimento")),valor,status};
  });
}
async function identity(r) {
  const bytes=new TextEncoder().encode(JSON.stringify([norm(r.fornecedor),norm(r.documento),r.vencimento,r.valor.toFixed(2)]));
  const hash=await crypto.subtle.digest("SHA-256",bytes);
  return "csv-pagar-"+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
}
export default function ImportarPagamentos() {
  const [rows,setRows]=useState([]),[message,setMessage]=useState(""),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false);
  async function select(e) {
    setRows([]);setConfirmed(false);setMessage("");
    const f=e.target.files?.[0];if(!f)return;
    try {
      if(f.size>5*1024*1024) throw new Error("Arquivo acima de 5 MB.");
      const parsed=parse(await f.text());if(!parsed.length)throw new Error("Arquivo sem títulos.");
      setRows(parsed);
    } catch(err){setMessage(err.message);}
  }
  async function save() {
    if(!confirmed||busy)return;
    setBusy(true);setMessage("");
    try {
      const {data,error}=await supabase.auth.getUser();if(error||!data.user)throw new Error("Entre novamente no Arthur.");
      let inserted=0,skipped=0;
      for(const r of rows) {
        const idempotency_key=await identity(r);
        // Confere também títulos cadastrados manualmente ou na tabela anterior.
        const [a,b]=await Promise.all([
          supabase.from("financeiro_lancamentos").select("id").eq("tipo","conta_pagar").eq("favorecido",r.fornecedor).eq("documento",r.documento).eq("vencimento",r.vencimento).eq("valor",r.valor).limit(1),
          supabase.from("contas_pagar").select("id").eq("fornecedor",r.fornecedor).eq("documento",r.documento).eq("vencimento",r.vencimento).eq("valor",r.valor).limit(1)
        ]);
        if(a.error||b.error)throw new Error("Falha ao conferir duplicidades. Importação interrompida.");
        if(a.data.length||b.data.length){skipped++;continue;}
        const {data:added,error:writeError}=await supabase.from("financeiro_lancamentos").upsert({
          tipo:"conta_pagar",descricao:r.fornecedor+" · "+r.documento,favorecido:r.fornecedor,
          documento:r.documento,vencimento:r.vencimento,valor:r.valor,status:r.status,
          origem:"Importação CSV de contas a pagar",idempotency_key,criado_por:data.user.id
        },{onConflict:"idempotency_key",ignoreDuplicates:true}).select("id");
        if(writeError)throw new Error("Falha ao gravar. Reimporte para continuar sem duplicar.");
        if(added?.length)inserted++;else skipped++;
      }
      setMessage(inserted+" título(s) gravado(s), "+skipped+" já existente(s) preservado(s).");
      setRows([]);setConfirmed(false);
    }catch(e){setMessage(e.message);}finally{setBusy(false);}
  }
  return <section className="settings-card" style={{margin:"16px 0",padding:16}}><details>
    <summary>Importar contas a pagar (CSV)</summary>
    <p>Use ponto e vírgula nas colunas fornecedor;documento;vencimento;valor;status. Datas em DD/MM/AAAA ou AAAA-MM-DD. Status aceitos são aberto, confirmado, pago e cancelado.</p>
    <input type="file" accept=".csv,text/csv" disabled={busy} onChange={select}/>
    {rows.length>0&&<><p>{rows.length} título(s) preparados.</p><label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Conferi os títulos e autorizo a importação.</label></>}
    <button disabled={!confirmed||busy} onClick={()=>void save()}>{busy?"Importando…":"Importar títulos"}</button>
    {message&&<p role="status">{message}</p>}
  </details></section>;
}
