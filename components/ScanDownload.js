"use client";
import {useState} from "react";
import {supabase} from "../lib/supabase";
export default function ScanDownload({query}){
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 async function download(){
  setBusy(true);setError("");
  try{
   const {data}=await supabase.auth.getSession();
   if(!data.session)throw new Error("Entre novamente no Arthur.");
   const r=await fetch("/api/historico-global?"+new URLSearchParams({q:query,full:"1"}),{headers:{Authorization:"Bearer "+data.session.access_token}});
   if(!r.ok)throw new Error("Não consegui exportar a varredura.");
   const blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement("a");
   a.href=url;a.download="arthur-varredura.jsonl";a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 return <div style={{marginTop:8}}><button type="button" onClick={download} disabled={busy} style={{border:"1px solid #8885",borderRadius:8,padding:"6px 10px",background:"transparent",color:"inherit",cursor:"pointer"}}>{busy?"Exportando fontes…":"Baixar registros da varredura"}</button>{error&&<small role="alert"> {error}</small>}</div>;
}

