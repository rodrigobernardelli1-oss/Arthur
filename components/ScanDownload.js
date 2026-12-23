"use client";
import {useEffect,useState} from "react";
import {supabase} from "../lib/supabase";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function headers(){
 const {data}=await supabase.auth.getSession();
 if(!data.session)throw new Error("Entre novamente no Arthur.");
 return {Authorization:"Bearer "+data.session.access_token};
}
function save(blob,name){
 const url=URL.createObjectURL(blob),a=document.createElement("a");
 a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export default function ScanDownload({id,query}){
 const [scan,setScan]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[part,setPart]=useState(0);
 const valid=uuid.test(id||"");
 useEffect(()=>{
  if(!valid)return;
  let alive=true,timer,started=Date.now();
  async function poll(){
   try{
    const h=await headers(),r=await fetch("/api/varredura?"+new URLSearchParams({id}),{headers:h,cache:"no-store"});
    if(r.status===401){if(alive)setScan({status:"legacy"});return;}
    if(!r.ok)throw new Error("Não consegui consultar o progresso.");
    const m=await r.json();if(!alive)return;
    setScan(m);setError("");
    if(["complete","partial","cancelled"].includes(m.status))return;
    if((m.status==="missing"&&Date.now()-started>10000)||(m.status==="running"&&Date.now()-Date.parse(m.updatedAt)>90000)){
     await fetch("/api/varredura",{method:"POST",headers:{...h,"Content-Type":"application/json"},body:JSON.stringify({id,action:"resume"})});
    }
   }catch(e){if(alive)setError(e.message);}
   if(alive)timer=setTimeout(poll,8000);
  }
  void poll();return()=>{alive=false;clearTimeout(timer);};
 },[id,valid]);
 async function download(n=null){
  setBusy(true);setError("");
  try{
   const h=await headers();
   if(!valid||scan?.status==="legacy"){
    const r=await fetch("/api/historico-global?"+new URLSearchParams({q:query,full:"1"}),{headers:h});
    if(!r.ok)throw new Error("Não consegui exportar a consulta.");
    save(await r.blob(),"arthur-varredura.jsonl");return;
   }
   const pieces=[];
   const first=n===null?0:n,last=n===null?scan.chunks:n+1;
   for(let i=first;i<last;i++){
    const r=await fetch("/api/varredura?"+new URLSearchParams({id,part:String(i)}),{headers:h});
    if(!r.ok)throw new Error("Não consegui baixar a parte "+(i+1)+".");
    pieces.push(await r.blob());
   }
   save(new Blob(pieces,{type:"application/x-ndjson"}),"arthur-varredura-"+id+(n===null?"":"-parte-"+(n+1))+".jsonl");
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 async function resume(){
  setBusy(true);setError("");
  try{
   const r=await fetch("/api/varredura",{method:"POST",headers:{...await headers(),"Content-Type":"application/json"},body:JSON.stringify({id,action:"resume"})});
   if(!r.ok)throw new Error("Não consegui retomar a varredura.");
   setScan(await r.json());
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 const button={border:"1px solid #8885",borderRadius:8,padding:"6px 10px",background:"transparent",color:"inherit",cursor:"pointer"};
 if(!valid||scan?.status==="legacy")return <button type="button" style={button} disabled={busy} onClick={()=>download()}>Exportar consulta</button>;
 return <div style={{display:"grid",gap:6,marginTop:8,fontSize:13}}>
  {!scan&&<small>Consultando varredura…</small>}
  {scan&&["missing","running"].includes(scan.status)&&<><small>Varredura em andamento · {scan.records||0} registros encontrados{scan.coverage?" · "+scan.coverage.length+" fontes concluídas":""}</small>
   <button type="button" style={button} disabled={busy} onClick={resume}>Retomar se necessário</button></>}
  {scan&&["complete","partial"].includes(scan.status)&&<>
   <small>{scan.status==="complete"?"Varredura concluída":"Varredura parcial"} · {scan.records} registros · {scan.chunks} partes</small>
   {!!scan.issues?.length&&<details><summary>Fontes com pendências</summary>{scan.issues.map((s,i)=><div key={i}>{s}</div>)}</details>}
   <button type="button" style={button} disabled={busy||!scan.chunks} onClick={()=>download()}>{busy?"Baixando…":"Baixar registros da varredura"}</button>
   {scan.chunks>1&&<div><select value={part} onChange={e=>setPart(Number(e.target.value))}>{Array.from({length:scan.chunks},(_,i)=><option key={i} value={i}>Parte {i+1}</option>)}</select> <button type="button" style={button} disabled={busy} onClick={()=>download(part)}>Baixar parte</button></div>}
  </>}
  {scan?.status==="cancelled"&&<small>Varredura cancelada.</small>}
  {error&&<small role="alert">{error}</small>}
 </div>;
}

