// Conferência de vencimentos em fontes estruturadas e documentos de programação.
const normalize = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function paymentDateRequest(message, today) {
  const t = normalize(message);
  if (!/\b(boletos?|contas?\s+(?:a\s+)?pagar|pagamentos?|pagar|pagamentos?\s+devidos|vencimentos?)\b/.test(t)) return null;
  if (/\b(semana|mes|meses|periodo|quinzena|proximos|atrasad|vencid)/.test(t)) return null;
  const explicit = t.match(/\b(\d{2})\/(\d{2})(?:\/(\d{4}))?\b/);
  let date = today;
  if (explicit) date = (explicit[3] || today.slice(0,4)) + "-" + explicit[2] + "-" + explicit[1];
  else if (/\bamanha\b/.test(t)) {
    const d = new Date(today + "T12:00:00Z"); d.setUTCDate(d.getUTCDate()+1); date = d.toISOString().slice(0,10);
  } else if (!/\bhoje\b/.test(t)) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date+"T12:00:00Z")) ||
      new Date(date+"T12:00:00Z").toISOString().slice(0,10)!==date) return null;
  return date;
}
export function dateVariants(date) {
  const [y,m,d] = date.split("-");
  return [date, d+"/"+m+"/"+y, d+"/"+m, d+"."+m+"."+y, d+"."+m];
}
export function scheduleExcerpts(text, date, limit=8) {
  const variants = dateVariants(date);
  const lines = String(text || "").split(/\r?\n/);
  const ranges = [];
  for (let i=0;i<lines.length;i++) {
    const line=lines[i];
    if (!variants.some(v => {
      const at=line.indexOf(v);
      return at>=0 && !/\d/.test(line[at-1]||"") && !/\d/.test(line[at+v.length]||"") &&
        !(v.length===5 && /^[/.]\d{4}/.test(line.slice(at+v.length)));
    })) continue;
    const start=Math.max(0,i-2), end=Math.min(lines.length,i+7);
    const last=ranges.at(-1);
    if (last && start<=last.end) last.end=end;
    else ranges.push({start,end});
  }
  return ranges.slice(0,limit).map(r=>lines.slice(r.start,r.end).join("\n").slice(0,2400)).filter(s=>s.trim());
}
export async function paymentDateEvidence(db, userId, date) {
  if (!date) return null;
  const variants = dateVariants(date);
  const result = { date, structured: [], documents: [], errors: [], incomplete: false };
  const jobs = ["contas_pagar","financeiro_lancamentos"].map(async table=>{
    try {
    const columns=table==="contas_pagar" ? "id,fornecedor,documento,vencimento,valor,status,observacao" :
      "id,tipo,descricao,favorecido,documento,vencimento,valor,status,observacao,origem";
    let q=db.from(table).select(columns,{count:"exact"}).eq("vencimento",date);
    if (table==="financeiro_lancamentos") q=q.ilike("tipo","%pagar%");
    const {data,error,count}=await q.order("id").range(0,999);
    if(error) {result.errors.push(table);return;}
    if(count>1000) result.incomplete=true;
    for(const row of data||[]) {
      if (/^(pago|paga|quitado|quitada|liquidado|liquidada|cancelado|cancelada|baixado|baixada)(?:\s+em\s+.*)?$/.test(normalize(row.status).trim())) continue;
      result.structured.push({source:table,...row});
    }
    } catch { result.errors.push(table); }
  });
  const pattern = variants.map(v=>"%"+v+"%");
  const readDocuments = async (table, columns, field, privateRows) => {
    try {
      let q=db.from(table).select(columns,{count:"exact"});
      if(privateRows) q=q.eq("usuario_id",userId);
      else q=q.eq("empresa_id","MEGA_SUL").eq("ativo",true);
      q=q.or(pattern.map(p=>field+".ilike."+p).join(","));
      const {data,error,count}=await q.order("criado_em",{ascending:false}).order("id",{ascending:false}).range(0,199);
      if(error) {result.errors.push(table);return;}
      if(count>200) result.incomplete=true;
      for (const row of data||[]) {
        const body=String(row[field]||"");
        // A data em texto é uma referência a conferir, inclusive se o trecho tratar de baixa.
        for (const excerpt of scheduleExcerpts(body,date,4)) {
          if (!/R\$\s*[\d.]+,\d{2}/i.test(excerpt) || !/pagar|bolet|provis|t[ií]tulo|protest|pagamento|venc|renegocia|contas?|baixa|pix|fornecedor/i.test(excerpt)) continue;
          result.documents.push({source:table,title:row.titulo||row.papel||"Documento",id:row.id,
            imported_at:row.criado_em||null,excerpt});
        }
      }
    } catch {result.errors.push(table);}
  };
  await Promise.all([...jobs,
    readDocuments("arthur_base_conhecimento","id,titulo,conteudo,criado_em","conteudo",false),
    ...(userId ? [readDocuments("arthur_mensagens","id,papel,conteudo,criado_em","conteudo",true)] : [])
  ]);
  result.documents.sort((a,b)=>Number(b.source==="arthur_base_conhecimento")-Number(a.source==="arthur_base_conhecimento") || String(b.imported_at||"").localeCompare(String(a.imported_at||"")));
  result.documents=[...new Map(result.documents.map(d=>[normalize(d.excerpt).replace(/\s+/g," ").trim(),d])).values()];
  if(result.documents.length>30) {result.documents=result.documents.slice(0,30);result.incomplete=true;}
  return result;
}
export function hasPaymentEvidence(evidence) {
  return Boolean(evidence && (evidence.structured.length || evidence.documents.length));
}
export function hasCategoricalNoPayments(answer) {
  return /\b(?:n[aã]o (?:h[aá]|existem?|tem|encontrei)|nenhum(?:a|as|s)?|sem)\s+(?:(?:registros?|de|de vencimento|boletos?|contas?|pagamentos?|pendentes?|programados?|cadastrados?|para|hoje|a pagar|com vencimento)\b[\s,]*){1,8}/i.test(String(answer||""));
}
