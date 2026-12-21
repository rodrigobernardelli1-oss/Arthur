"use client";
import {useState} from "react";
import Shell from "../../../components/Shell";
import {supabase} from "../../../lib/supabase";
import {importFinanceBackup} from "../../../lib/finance-backup-import";
export default function Backups(){
 const [files,setFiles]=useState([]),[busy,setBusy]=useState(false),[log,setLog]=useState([]),[result,setResult]=useState(null);
 async function run(){
  setBusy(true);setLog([]);setResult(null);
  try{
   const {data,error}=await supabase.auth.getUser();if(error||!data.user)throw new Error("Entre novamente no Arthur.");
   for(const file of files){
    setLog(old=>[...old,"Lendo "+file.name]);
    const r=await importFinanceBackup(supabase,data.user.id,file);
    setLog(old=>[...old,`${r.cut} · ${r.parts} partes salvas · ${r.omitted} arquivos binários ou auxiliares não importados.`]);
   }
   const r=await supabase.rpc("arthur_unir_financeiro_total");if(r.error)throw r.error;
   setResult(r.data);
  }catch(e){setLog(old=>[...old,"Erro: "+(e.message||"Falha na importação.")]);}
  finally{setBusy(false);}
 }
 return <Shell titulo="Backups financeiros" sub="Importe textos e planilhas CSV dos ZIPs e reúna os registros no Financeiro Total.">
  <div className="settings-card">
   <p>Selecione os ZIPs originais. PDFs, imagens e outros arquivos binários precisam de envio separado.</p>
   <input type="file" accept=".zip,application/zip" multiple disabled={busy} onChange={e=>setFiles(Array.from(e.target.files||[]))}/>
   <button className="primary-button" disabled={busy||!files.length} onClick={run}>{busy?"Importando…":"Importar e reunir"}</button>
   <div role="status">{log.map((x,i)=><p key={i}>{x}</p>)}</div>
   {result&&<p><a href={"/agente?conversa="+result.conversa_id}>Abrir Financeiro Total</a> · {result.partes_backup} partes de backup na conversa.</p>}
  </div>
 </Shell>;
}
