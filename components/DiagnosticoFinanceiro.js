"use client";
import {useState} from "react";
import {supabase} from "../lib/supabase";
export default function DiagnosticoFinanceiro(){
 const [busy,setBusy]=useState(false),[result,setResult]=useState(null),[error,setError]=useState("");
 async function run(){
  setBusy(true);setError("");setResult(null);
  try{
   const {data}=await supabase.auth.getSession();
   if(!data.session)throw Error("Entre novamente no Arthur.");
   const response=await fetch("/api/diagnostico-financeiro",{method:"POST",headers:{Authorization:"Bearer "+data.session.access_token}});
   const body=await response.json();
   if(!response.ok)throw Error(body.error||"Falha no diagnóstico.");
   setResult(body);
  }catch(e){setError(e.message||"Falha no diagnóstico.");}
  finally{setBusy(false);}
 }
 return <details style={{margin:"16px 0"}}><summary>Diagnóstico de IA do Financeiro</summary>
  <p>Compara GPT, Gemini e Automático com cinco comprovantes fictícios. Pode consumir créditos dos provedores.</p>
  <button type="button" disabled={busy} onClick={run}>{busy?"Testando modelos…":"Executar diagnóstico"}</button>
  {error&&<p role="alert">{error}</p>}
  {result&&<div>{result.results.map(r=><section key={r.modo} style={{marginTop:12}}>
   <strong>{r.modo}</strong>
   <p>{r.erro||((r.cinco_titulos&&r.formato_completo)?"Cinco títulos encontrados e formatados.":"Resultado parcial. Confira os detalhes.")}</p>
   <details><summary>Detalhes do teste</summary><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{JSON.stringify(r,null,2)}</pre></details>
  </section>)}</div>}
 </details>;
}
