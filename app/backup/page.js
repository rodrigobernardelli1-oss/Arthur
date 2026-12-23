"use client";
import {useEffect,useState} from "react";
import Shell from "../../components/Shell";
import {supabase} from "../../lib/supabase";
import styles from "./backup.module.css";
import BackupSearchPanel from "../../components/BackupSearchPanel";
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const dateLabel=s=>s?s.split("-").reverse().join("/"):"";
const stamp=s=>s?new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}).format(new Date(s)):"";
const modes=[["geral","Backup geral","Chats e banco de dados"],["chats","Somente chats","Mensagens enviadas e respostas"],["banco","Somente banco","Registros e alterações dos módulos"]];
export default function BackupPage(){
 const [setup,setSetup]=useState(null);
 const [day,setDay]=useState(""),[mode,setMode]=useState("geral"),[items,setItems]=useState([]),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
 async function headers(){
  const {data}=await supabase.auth.getSession();
  if(!data.session)throw new Error("Entre novamente no Arthur.");
  return {Authorization:"Bearer "+data.session.access_token};
 }
 async function refresh(){
  const r=await fetch("/api/backup",{headers:await headers(),cache:"no-store"});
  const j=await r.json();if(!r.ok)throw new Error(j.error||"Falha ao listar backups.");
  setItems(j.backups||[]);
 }
 useEffect(()=>{
  setDay(today());refresh().catch(e=>setError(e.message));
  (async()=>{try{const r=await fetch("/api/backup?status=1",{headers:await headers(),cache:"no-store"});if(r.ok)setSetup(await r.json());}catch{}})();
 },[]);
 async function generate(e){
  e.preventDefault();if(busy)return;
  setBusy(true);setError("");setNotice("");
  try{
   const r=await fetch("/api/backup",{method:"POST",headers:{...await headers(),"Content-Type":"application/json"},body:JSON.stringify({data:day,tipo:mode})});
   const j=await r.json();if(!r.ok)throw new Error(j.error||"Falha ao gerar.");
   setNotice(j.backup.completo?"Backup salvo.":"Backup parcial salvo. Confira os avisos na lista.");
   await refresh();
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 async function download(id){
  setError("");
  try{
   const r=await fetch("/api/backup?id="+encodeURIComponent(id),{headers:await headers()});
   if(!r.ok)throw new Error("Não consegui baixar o backup.");
   const {url}=await r.json(),a=document.createElement("a");
   a.href=url;a.rel="noopener";a.click();
  }catch(e){setError(e.message);}
 }
 return <Shell titulo="💾 Backup" sub="Arquivos dos chats e módulos do Arthur, organizados por dia.">
  <div className={styles.wrap}>
   <form className={styles.card} onSubmit={generate}>
    <h3>Criar backup</h3>
    <label className={styles.date}>Data do backup<input type="date" required max={today()} value={day} onChange={e=>setDay(e.target.value)}/></label>
    <fieldset className={styles.options}><legend>Conteúdo</legend>{modes.map(([key,title,desc])=><label key={key} className={mode===key?styles.selected:""}>
     <input type="radio" name="modo" checked={mode===key} onChange={()=>setMode(key)}/><span><strong>{title}</strong><small>{desc}</small></span>
    </label>)}</fieldset>
    <button className={styles.primary} disabled={busy||!day}>{busy?"Gerando arquivos…":"Gerar e salvar backup"}</button>
    {notice&&<p role="status">{notice}</p>}{error&&<p role="alert" className={styles.error}>{error}</p>}
   </form>
   <div className={styles.card}><h3>Backup automático geral</h3><p>Agendamento previsto para 23h59, horário de Brasília, com fechamento à meia-noite.</p>
    {setup&&<><p>{setup.agendado?"✅ Conta configurada para o agendamento.":"⚠️ Configure ARTHUR_BACKUP_USER_ID na Vercel com o ID desta conta e verifique CRON_SECRET."}</p>
    {setup.agendado&&<p>Auditoria disponível desde {stamp(setup.auditoriaDesde)}.</p>}
    {!setup.agendado&&<p>ID da conta <code>{setup.conta}</code></p>}
    {!setup.agendado&&<button type="button" onClick={()=>navigator.clipboard?.writeText(setup.conta)}>Copiar ID da conta</button>}
    {!setup.auditoria&&<p>⚠️ Aplique a migração 07_arthur_backup.sql no Supabase para registrar alterações e exclusões.</p>}</>}</div>
   <div className={styles.card}><BackupSearchPanel /></div>
   <div className={styles.card}><h3>Backups salvos</h3>
    {!items.length?<p>Nenhum backup encontrado.</p>:items.map(b=><article key={b.id} className={styles.item}>
     <div><strong>{b.automatico?"Backup automático geral":"Backup manual"} · {dateLabel(b.data)}</strong>
     <small>{b.tipo} · Gerado em {stamp(b.gerado_em)} · {b.completo?"Concluído":"Parcial"}</small>
     {!!b.avisos?.length&&<details><summary>Ver avisos</summary><ul>{b.avisos.map((a,i)=><li key={i}>{a}</li>)}</ul></details>}</div>
     <button type="button" onClick={()=>download(b.id)}>Baixar ZIP</button>
    </article>)}
   </div>
  </div>
 </Shell>;
}


