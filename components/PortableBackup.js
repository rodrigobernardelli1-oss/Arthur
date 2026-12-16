"use client";
import { useState } from "react";
import { makePortableBackup, verifyPortableBackup, downloadPortableBackup } from "../lib/portable-backup";

export default function PortableBackup() {
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [progress,setProgress]=useState("");
  async function exportFile() {
    setBusy(true); setMessage("");
    try {
      const backup=await makePortableBackup(setProgress);
      downloadPortableBackup(backup);
      setMessage(backup.warnings.length ? "Arquivo baixado com pendências: "+backup.warnings.join(" | ") : "Arquivo gerado. Guarde uma cópia em local seguro.");
    } catch(e) { setMessage("Falha na exportação: "+e.message); }
    finally {setBusy(false); setProgress("");}
  }
  async function verify(event) {
    const file=event.target.files?.[0]; if(!file) return;
    setBusy(true); setMessage("");
    try {
      const result=await verifyPortableBackup(file);
      setMessage("Integridade dos trechos verificada · "+result.rows+" registros exportados."+(result.warnings.length ? " Há pendências: "+result.warnings.join(" | ") : ""));
    } catch(e) {setMessage("Falha na verificação: "+e.message);}
    finally {setBusy(false); event.target.value="";}
  }
  return <div className="settings-section"><div className="settings-card">
    <h2>Backup externo do conhecimento</h2>
    <p>Exporte os registros acessíveis à sua conta em JSON e guarde o arquivo fora do Supabase. A cópia inclui dados das tabelas disponíveis e seus chats do Arthur.</p>
    <p>Arquivos binários do Storage e conversas externas do ChatGPT ficam de fora. A exportação é feita por etapas e pode ter alterações concorrentes. Guarde o arquivo em local protegido, pois contém dados da empresa.</p>
    <button type="button" className="primary-button" disabled={busy} onClick={exportFile}>Exportar backup</button>
    <p><label>Verificar arquivo exportado <input type="file" accept=".json,application/json" disabled={busy} onChange={verify} /></label></p>
    <div role="status">{progress && <p>{progress}</p>}{message && <p>{message}</p>}</div>
  </div></div>;
}
