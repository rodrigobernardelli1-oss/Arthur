"use client";
import { useState } from "react";
import Shell from "../../../components/Shell";
import { supabase } from "../../../lib/supabase";
const LINKS={
  financeiro:{label:"💲 Financeiro",id:"6af4a953-a0b0-83e9-b935-b15526c3c782"},
  producao:{label:"🏭 Produção e OS",id:"6af4aa96-7760-83e9-a596-fe53dcb227ba"},
  logistica:{label:"🚚 Logística e Veículos",id:"6af4ae43-aca8-83e9-b9f4-a5a7d1a4bc3b"},
  agente:{label:"👨 Agente Arthur",id:"6af4b1f8-bfb4-83e9-9389-67d31a26ad71"}
};
const url=id=>"https://chatgpt.com/g/g-p-6af4a0485d388191b25060b6c7f10787/c/"+id;
function prepare(file) {
  const sector=file?.sector, link=LINKS[sector];
  if (!link || file.source!==url(link.id) || !Array.isArray(file.messages) || !file.messages.length) throw new Error("Fonte fora dos quatro chats autorizados ou arquivo inválido.");
  const seen=new Map();
  return file.messages.map(m=>{
    if (!["user","assistant"].includes(m.role)||typeof m.text!=="string"||!m.text.trim()||m.text.length>200000) throw new Error("Mensagem inválida.");
    const key=JSON.stringify([m.role,m.text]),occurrence=seen.get(key)||0;seen.set(key,occurrence+1);
    return {role:m.role,text:m.text,date:typeof m.date==="string"?m.date:"",occurrence};
  });
}
function batches(messages) {
  const all=[];let batch=[],size=0;
  for (const m of messages) {
    const n=new TextEncoder().encode(JSON.stringify(m)).length;
    if (batch.length&&(size+n>850000||batch.length>=30)) {all.push(batch);batch=[];size=0;}
    batch.push(m);size+=n;
  }
  if(batch.length)all.push(batch);
  return all;
}
export default function VincularChats() {
  const [files,setFiles]=useState([]),[busy,setBusy]=useState(false),[confirmed,setConfirmed]=useState(false),[log,setLog]=useState([]);
  async function select(e) {
    setConfirmed(false);setLog([]);setFiles([]);
    try {
      const parsed=[];
      for (const f of Array.from(e.target.files||[])) {
        if(f.size>5000000) throw new Error("Arquivo acima de 5 MB.");
        const data=JSON.parse(await f.text()),messages=prepare(data);
        if(parsed.some(p=>p.sector===data.sector))throw new Error("Selecione uma única fonte por setor.");
        parsed.push({sector:data.sector,source:data.source,messages});
      }
      setFiles(parsed);
    } catch(err){setLog([err.message]);}
  }
  async function sync() {
    if (!confirmed||busy) return;
    setBusy(true);setLog([]);
    const report=t=>setLog(l=>[...l,t]);
    try {
      const {data,error}=await supabase.auth.getSession();
      if(error||!data?.session)throw new Error("Entre novamente no Arthur.");
      for(const f of files) {
        let added=0,duplicates=0;
        for(const batch of batches(f.messages)) {
          const response=await fetch("/api/sincronizar-historicos",{method:"POST",
            headers:{"Content-Type":"application/json",Authorization:"Bearer "+data.session.access_token},
            body:JSON.stringify({sector:f.sector,source:f.source,messages:batch})});
          const result=await response.json().catch(()=>null);
          if(!response.ok||!result)throw new Error(result?.error||"Falha no lote. Repita para continuar sem duplicar.");
          added+=result.inserted;duplicates+=result.duplicates;
        }
        report(LINKS[f.sector].label+" · "+added+" partes novas, "+duplicates+" existentes.");
      }
      report("Sincronização concluída.");setConfirmed(false);
    } catch(e){report("Sincronização parcial · "+e.message);}
    finally {setBusy(false);}
  }
  return <Shell titulo="Chats vinculados" sub="Fontes de conhecimento do projeto Arthur 3.0.">
    <div className="settings-section"><div className="settings-card">
      <a href="/configuracoes">Voltar às configurações</a>
      {Object.values(LINKS).map(l=><p key={l.id}><a href={url(l.id)} target="_blank" rel="noreferrer">{l.label} ↗</a></p>)}
      <p>Os links identificam a origem. Novas mensagens exigem uma exportação atualizada ou importação do texto. O link privado sozinho não fornece acesso automático.</p>
      <label>Selecionar arquivos de sincronização JSON <input type="file" multiple accept=".json,application/json" disabled={busy} onChange={select}/></label>
      {files.map(f=><p key={f.sector}>{LINKS[f.sector].label} · {f.messages.length} mensagens</p>)}
      <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> Confirmo os quatro chats selecionados.</label>
      <button className="primary-button" disabled={!files.length||!confirmed||busy} onClick={sync}>{busy?"Sincronizando…":"Sincronizar conhecimento"}</button>
      <div role="status">{log.map((t,i)=><p key={i}>{t}</p>)}</div>
    </div></div>
  </Shell>;
}
