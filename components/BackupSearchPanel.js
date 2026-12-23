"use client";
import {useRef,useState,useEffect} from "react";
import {supabase} from "../lib/supabase";
import {readBackupSearch} from "../lib/backup-search-client";
export default function BackupSearchPanel(){
 const [term,setTerm]=useState(""),[date,setDate]=useState(""),[rows,setRows]=useState([]),[coverage,setCoverage]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const active=useRef(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 async function search(e){
  e.preventDefault();if(busy||(!term.trim()&&!date))return;
  setRows([]);setCoverage(null);setError("");setBusy(true);
  const ctrl=new AbortController();active.current=ctrl;
  const found=[];let truncated=false;
  try{
   const {data}=await supabase.auth.getSession();if(!data.session)throw new Error("Entre novamente no Arthur.");
   const result=await readBackupSearch({token:data.session.access_token,term,date,signal:ctrl.signal,onRecord:r=>{
    if(found.length<5000){found.push(r);if(found.length%50===0)setRows([...found]);}else truncated=true;
   }});
   setRows(found);setCoverage({...result,truncated});
  }catch(e){setRows(found);setError(ctrl.signal.aborted?"Busca interrompida.":e.message);}
  finally{active.current=null;setBusy(false);}
 }
 const field={padding:9,border:"1px solid #8886",borderRadius:8,background:"transparent",color:"inherit"};
 return <section style={{display:"grid",gap:12}}>
  <strong>🔎 Pesquisar conteúdo dos backups</strong>
  <form onSubmit={search} style={{display:"grid",gap:8}}>
   <label>Palavra ou referência<input style={{...field,display:"block",width:"100%"}} value={term} onChange={e=>setTerm(e.target.value)} placeholder="Fornecedor, OS, trecho…"/></label>
   <label>Data do registro<input style={{...field,display:"block"}} type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
   <button disabled={busy||(!term.trim()&&!date)}>{busy?"Pesquisando…":"Pesquisar backups"}</button>
   {busy&&<button type="button" onClick={()=>active.current?.abort()}>Interromper</button>}
  </form>
  {error&&<p role="alert">{error}</p>}
  {coverage&&<small>{rows.length} resultados exibidos. {coverage.complete&&!coverage.truncated?"Busca concluída.":"Cobertura parcial. Refine a busca por data ou referência."}</small>}
  {rows.map((r,i)=><details key={i} style={{border:"1px solid #8885",borderRadius:8,padding:10}}>
   <summary>{r.secao} · {r.data?.split("-").reverse().join("/")||r.backup}</summary>
   <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{JSON.stringify(r.dados,null,2)}</pre>
  </details>)}
 </section>;
}

