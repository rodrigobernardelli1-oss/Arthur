"use client";
import {useState} from "react";
import Shell from "../../../components/Shell";
import {supabase} from "../../../lib/supabase";
export default function FinanceiroTotal(){
 const [result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function unite(){
  setBusy(true);setError("");
  try{
   const {data,error}=await supabase.rpc("arthur_unir_financeiro_total");
   if(error) throw error;
   setResult(data);
  }catch{setError("Não foi possível unir os históricos. Confira se a migração Financeiro Total foi aplicada no Supabase.");}
  finally{setBusy(false);}
 }
 return <Shell titulo="Financeiro Total" sub="Reúna os históricos e backups em uma conversa principal.">
  <div className="settings-section"><div className="settings-card">
   <p>A ordem será Financeiro, Financeiro 2.0, Financeiro 2.1, backups e conversas recentes do Arthur. Os originais ficam arquivados.</p>
   <button className="primary-button" disabled={busy} onClick={unite}>{busy?"Reunindo…":"Reunir históricos"}</button>
   {error&&<p role="alert">{error}</p>}
   {result&&<p role="status">{result.mensagens} mensagens reunidas, {result.historicos} históricos e {result.partes_backup} partes de backup. <a href={"/agente?conversa="+result.conversa_id}>Abrir Financeiro Total</a></p>}
  </div></div>
 </Shell>;
}
