import { supabase } from "./supabase";

const TABLES = [
  ["arthur_base_conhecimento","id","company"], ["arthur_memorias","id"],
  ["arthur_conversas","id","user"], ["arthur_mensagens","id","user"],
  ["arthur_resposta_interface","request_id","user"], ["arthur_memoria_pagamentos","id","user"], ["arthur_memoria_os","id","user"], ["arthur_conferencias_arte","id"],
  ["financeiro_lancamentos","id"], ["contas_receber_fotografias","id"],
  ["contas_pagar","id"], ["retiradas","id"], ["os_producao","id"], ["compras_cordoes","id"]
];
async function sha256(text) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), b=>b.toString(16).padStart(2,"0")).join("");
}
export async function makePortableBackup(progress) {
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user) throw new Error("Entre novamente no Arthur.");
  const uid = auth.user.id, created = new Date().toISOString();
  const tables = {}, warnings = [], chatIds = new Set();
  for (const [name, key, scope] of TABLES) {
    const pages = []; let count=0, expected=null;
    try {
      for (let offset=0;;offset+=250) {
        let q = supabase.from(name).select("*", { count:"exact" });
        if (scope==="user") q=q.eq("usuario_id",uid);
        if (scope==="company") q=q.eq("empresa_id","MEGA_SUL");
        if (name==="arthur_resposta_interface") q=q.order("conversa_id");
        const { data, error, count: total } = await q.order(key).range(offset,offset+249);
        if (error) throw new Error(error.message);
        if (expected===null) expected=total;
        else if (total!==expected) throw new Error("A tabela mudou durante a cópia. Gere novamente.");
        let rows=data || []; count+=rows.length;
        if (name==="arthur_conversas") {
          rows=rows.filter(r=>r.pasta!=="Sincronização");
          rows.forEach(r=>chatIds.add(r.id));
        }
        if (name==="arthur_mensagens" || name==="arthur_resposta_interface") rows=rows.filter(r=>chatIds.has(r.conversa_id));
        if (rows.length) {
          const json=JSON.stringify(rows);
          pages.push({json,sha256:await sha256(json),count:rows.length});
        }
        progress(name+" · "+count+(expected===null?"":" / "+expected));
        if (!data || data.length<250) break;
      }
      if (expected!==null && count!==expected) throw new Error("Quantidade lida diferente da quantidade informada.");
      tables[name]={status:"complete",read:count,expected,pages};
    } catch (e) {
      tables[name]={status:"partial",read:count,expected,pages};
      warnings.push(name+": "+e.message);
    }
  }
  return {format:"arthur-portable-backup",version:1,created,scope:"MEGA_SUL; chats da conta autenticada",
    exclusions:["Arquivos binários do Storage","Conversas externas do ChatGPT","Conversas de cópias internas"],tables,warnings};
}
export async function verifyPortableBackup(file) {
  const backup=JSON.parse(await file.text());
  if (backup.format!=="arthur-portable-backup" || backup.version!==1 || !backup.tables) throw new Error("Formato de backup desconhecido.");
  let pages=0, rows=0;
  for (const [name, table] of Object.entries(backup.tables)) {
    if (!Array.isArray(table.pages)) throw new Error("Tabela inválida: "+name);
    for (const page of table.pages) {
      if (await sha256(page.json)!==page.sha256) throw new Error("Verificação falhou em "+name);
      const data=JSON.parse(page.json);
      if (!Array.isArray(data) || data.length!==page.count) throw new Error("Contagem inválida em "+name);
      pages++; rows+=data.length;
    }
  }
  return {pages,rows,warnings:backup.warnings || [],created:backup.created};
}
export function downloadPortableBackup(backup) {
  const blob=new Blob([JSON.stringify(backup)],{type:"application/json"});
  const url=URL.createObjectURL(blob), a=document.createElement("a");
  a.href=url; a.download="Arthur_3_0_Backup_"+backup.created.slice(0,10)+".json";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
