// Relatório determinístico. Valores monetários são calculados em centavos.
const norm = v => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const clean = v => norm(v).replace(/[^a-z0-9]+/g," ").trim();
const escape = v => String(v ?? "").replace(/\|/g," / ").replace(/[\r\n]+/g," ").trim();
export function cents(v) {
 if(v===null || v===undefined || v==="")return null;
 let s=String(v).trim().replace(/R\$|\s/g,"");
 if(s.includes(","))s=s.replace(/\./g,"").replace(",",".");
 if(!/^-?\d+(?:\.\d{1,2})?$/.test(s))return null;
 const negative=s.startsWith("-");if(negative)s=s.slice(1);
 const [a,b=""]=s.split(".");
 const n=Number(a)*100+Number(b.padEnd(2,"0"));
 return Number.isSafeInteger(n)?(negative?-n:n):null;
}
export const money = n => (n/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
function date(v) {
 if(!v)return "";
 const s=String(v),b=s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
 const d=b?b[3]+"-"+b[2]+"-"+b[1]:s.slice(0,10);
 if(["1899-12-31","1900-01-01","1999-12-31"].includes(d) || !/^\d{4}-\d{2}-\d{2}$/.test(d))return "";
 const t=new Date(d+"T12:00:00Z");
 return !Number.isNaN(t.valueOf())&&t.toISOString().slice(0,10)===d?d:"";
}
const shift=(d,n)=>{const t=new Date(d+"T12:00:00Z");t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10);};
const br=d=>d?d.split("-").reverse().join("/"):"";
const day=d=>["dom.","seg.","ter.","qua.","qui.","sex.","sáb."][new Date(d+"T12:00:00Z").getUTCDay()];
function week(d){return shift(d,-((new Date(d+"T12:00:00Z").getUTCDay()+1)%7));}
function method(r){
 const explicit=r.forma_pagamento || r.forma || "";
 if(explicit)return explicit;
 const s=[r.observacao,r.descricao,r.origem].filter(Boolean).join(" ");
 return (/\bpix\b/i.test(s)?"Pix":/\bboleto\b/i.test(s)?"Boleto":/\bdinheiro\b/i.test(s)?"Dinheiro":/\bcheque\b/i.test(s)?"Cheque":/\bcart[aã]o\b/i.test(s)?"Cartão":"");
}
export function unconfirmedPaymentActions(actions, paidRows, query) {
 const terms=(query.terms||[]).map(clean);
 return actions.filter(action=>{
  const d=action.dados||{};
  if(action.status!=="pendente" ||
    (action.acao!=="baixar_financeiro" && (action.acao!=="criar_financeiro" || !d.baixa_documentada)))return false;
  const effective=date(d.data||d.baixa_documentada?.data||action.reported);
  if(query.from && (!effective||effective<query.from||effective>query.to))return false;
  const context=clean([d.favorecido,d.descricao,d.documento].join(" "));
  if(terms.length&&!terms.some(term=>context.includes(term)))return false;
  const name=clean(d.favorecido), doc=clean(d.documento), value=cents(d.valor);
  return !paidRows.some(row=>{
   if(row.parcial || /parcial/i.test(row.status||""))return false;
   const id=row.financeiro_id??(row.source==="financeiro_lancamentos"?row.id:null);
   if(d.registro_id!=null && id!=null)return String(d.registro_id)===String(id);
   return !!(doc && name && value!==null && effective && effective===date(row.date||row.efetivado_em) &&
    doc===clean(row.documento) && name===clean(row.name||row.favorecido||row.fornecedor) && value===cents(row.valor) &&
    (!date(d.vencimento)||!date(row.vencimento)||date(d.vencimento)===date(row.vencimento)));
  });
 });
}

export function pendingPaymentLabel(action) {
 const d=action.dados||{};
 const value=cents(d.valor);
 return [escape(d.favorecido||d.descricao||"Baixa financeira"),escape(d.documento),
  br(date(d.data||d.baixa_documentada?.data||action.reported)),value!==null?money(value):""].filter(Boolean).join(" · ");
}
// Uma referência documental igual em fontes diferentes permite vincular apenas
// quando favorecido, valor e data de pagamento também coincidem.
export function buildPaymentReport(result) {
 const q=result.query, rows=[], unresolved=[], byKey=new Map();
 for(const r of result.rows||[]){
  if(r.source==="retiradas"){unresolved.push("Retirada registrada · "+escape(r.name||r.favorecido)+" · "+(cents(r.valor)!==null?money(cents(r.valor)):"valor não informado")+" · "+br(date(r.date)));continue;}
  const d=date(r.date),v=cents(r.valor),name=escape(r.name||r.favorecido||r.fornecedor||r.descricao||"Favorecido não identificado");
  if(!d||r.dateAssumed||v===null){unresolved.push([name,v!==null?money(v):"Valor não identificado",r.dateAssumed?"Data do aviso "+br(d):"Data não confirmada",r.documento].filter(Boolean).join(" · "));continue;}
  if(q.from && (d<q.from || d>q.to))continue;
  const doc=clean(r.documento);
  const key=doc?[doc,clean(name),v,d].join("|"):"";
  const old=key&&byKey.get(key);
  if(old && !old.sources.includes(r.source)){old.sources.push(r.source);continue;}
  const item={date:d,due:date(r.vencimento),competence:date(r.competencia),status:escape(r.status||"pago"),value:v,name,document:escape(r.documento),method:escape(method(r)),details:escape(r.descricao&&clean(r.descricao)!==clean(name)?r.descricao:""),sources:[r.source],conversation:r.conversa_id,category:escape(r.categoria),bank:escape(r.conta_bancaria)};
  rows.push(item);if(key)byKey.set(key,item);
 }
 // Sem documento, coincidência entre cadastros exige revisão antes de somar.
 const coincidences=new Map();
 for(const r of rows){
  const key=[r.date,clean(r.name),r.value].join("|");
  if(!coincidences.has(key))coincidences.set(key,[]);
  coincidences.get(key).push(r);
 }
 const ambiguous=new Set();
 for(const group of coincidences.values()){
  if(group.length>1 && new Set(group.flatMap(r=>r.sources)).size>1){
   for(const r of group)ambiguous.add(r);
   unresolved.push("Possível duplicidade · "+group[0].name+" · "+br(group[0].date)+" · "+money(group[0].value));
  }
 }
 for(let i=rows.length-1;i>=0;i--)if(ambiguous.has(rows[i]))rows.splice(i,1);
 rows.sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name,"pt-BR"));
 const evidence=[],historical=[],seen=new Set();
 const confirmedRequests=new Set((result.confirmedMemory||[]).map(row=>row.request_id).filter(Boolean));
 for(const m of result.mentions||[]){
  const key=[clean(m.text),date(m.date)].join("|");
  if(!clean(m.text)||seen.has(key))continue;
  seen.add(key);
  if(m.source==="arthur_base_conhecimento"&&m.name&&cents(m.amount)!==null){
   const name=clean(m.name), value=cents(m.amount);
   const overlaps=rows.some(row=>row.value===value &&
     (row.date===date(m.date)||m.dateKind==="referencia") &&
     name && (clean(row.name).includes(name)||name.includes(clean(row.name))));
   if(!overlaps)historical.push(m);
  }else if(m.confirmation && !confirmedRequests.has(m.requestId) && !rows.some(row=>clean(row.name).length>=4 &&
    clean(m.text).includes(clean(row.name)) && (!m.date||row.date===date(m.date)))){
   evidence.push([escape(m.text),m.date?"Pagamento em "+br(date(m.date)):
    date(m.reported)?"Informado em "+br(date(m.reported)):"Data do pagamento não identificada"].join(" · "));
  }
 }
 for(const r of result.undated||[])unresolved.push([escape(r.favorecido||r.fornecedor||r.descricao),cents(r.valor)!==null?money(cents(r.valor)):"",r.reason||"Data a confirmar"].filter(Boolean).join(" · "));
 const documents=[],docSeen=new Set();
 for(const f of result.reviewedDocuments||[]){
  const e=f.extraction||{},d=date(e.data_pagamento),v=cents(e.valor);
  if(q.from && d && (d<q.from||d>q.to))continue;
  const hay=clean([e.favorecido,e.documento,e.observacao,f.name].join(" "));
  if(q.terms?.length && !q.terms.some(t=>hay.includes(clean(t))))continue;
  const key=e.documento&&d&&v!==null?[clean(e.documento),d,v].join("|"):f.storagePath||f.name;
  if(docSeen.has(key))continue;docSeen.add(key);
  const linked=!!(d&&v!==null&&rows.some(r=>r.date===d&&r.value===v&&
    ((e.documento&&r.document&&clean(e.documento)===clean(r.document)) ||
     (e.favorecido&&clean(e.favorecido)===clean(r.name)))));
  documents.push([escape(e.favorecido||f.name),d?"Data "+br(d):"Data de pagamento não identificada",
   v!==null?money(v):"Valor não identificado",escape(e.forma),escape(e.documento),
   linked?"Correspondência com baixa listada":e.pagamento_confirmado?"Pagamento indicado no documento":"Pagamento não confirmado pelo documento",
   "Arquivo: "+escape(f.name)].filter(Boolean).join(" · "));
 }
 const total=rows.reduce((a,r)=>a+r.value,0);
 const groups=new Map();
 for(const r of rows){const w=week(r.date);if(!groups.has(w))groups.set(w,[]);groups.get(w).push(r);}
 return {query:q,rows,groups,total,evidence,historical,unresolved,documents,complete:!!result.complete};
}
export function paymentReportStyle(standards=[],request="") {
 const text=[...standards.map(s=>norm(s.conteudo)),norm(request)].join("\n");
 const format=[...text.matchAll(/\b(?:sem tabela[s]?|em lista|uma informacao por linha|em tabela[s]?|use tabela[s]?|com tabela[s]?|como tabela[s]?)\b/g)].at(-1)?.[0]||"";
 return {list:/sem tabela|em lista/.test(format)};
}
export function renderPaymentReport(result,style={}) {
 const r=buildPaymentReport(result),q=r.query;
 const out=["**💳 Pagamentos identificados · "+(q.from?br(q.from)+(q.to!==q.from?" a "+br(q.to):""):"Todo o histórico")+"**",
  r.rows.length?"**Total com data confirmada** · "+money(r.total)+" · "+r.rows.length+" registro(s)":
    "**Nenhuma baixa com data e valor localizada no cadastro ou na Memória para esta consulta.**",
  "O total considera as baixas identificadas com data e valor.",
  "**Resumo por semana**","| Semana (sáb. a sex.) | Registros | Valor |","| --- | ---: | ---: |"];
 for(const [w,rows] of r.groups){
  const start=q.from&&q.from>w?q.from:w,end=q.to&&q.to<shift(w,6)?q.to:shift(w,6);
  out.push("| "+br(start)+" a "+br(end)+" | "+rows.length+" | "+money(rows.reduce((a,v)=>a+v.value,0))+" |");
 }
 if(r.rows.length)out.push("| **Total identificado** | **"+r.rows.length+"** | **"+money(r.total)+"** |");
 else out.splice(out.indexOf("**Resumo por semana**"));
 if(style.list&&r.rows.length){
  const at=out.findIndex(line=>line==="**Resumo por semana**");
  out.splice(at+1,out.length-at-1,...[...r.groups].map(([w,rows])=>"• "+br(w)+" a "+br(shift(w,6))+" · "+money(rows.reduce((n,row)=>n+row.value,0))));
 }
 for(const [w,rows] of r.groups){
  const start=q.from&&q.from>w?q.from:w,end=q.to&&q.to<shift(w,6)?q.to:shift(w,6);
  out.push("","**"+br(start)+" a "+br(end)+" · "+money(rows.reduce((a,v)=>a+v.value,0))+"**");
  const days=new Map();for(const row of rows){if(!days.has(row.date))days.set(row.date,[]);days.get(row.date).push(row);}
  for(const [d,items] of days){
   out.push("","**"+br(d)+" · "+day(d)+" · "+money(items.reduce((a,v)=>a+v.value,0))+"**");
   if(!style.list)out.push("| Favorecido | Documento e forma | Vencimento | Competência | Situação | Valor |","| --- | --- | --- | --- | --- | ---: |");
   for(const item of items){
    const cells=[escape(item.name),escape([item.document,item.method,item.bank,item.category,item.details,/^[a-f0-9-]{36}$/i.test(item.conversation||"")?"[Abrir origem](/agente?conversa="+item.conversation+")":""].filter(Boolean).join(" · ")||"Não informado"),
      br(item.due)||"Data a confirmar",br(item.competence)||"Data a confirmar",/parcial/i.test(item.status)?"🟡 "+item.status:"✅ "+item.status,money(item.value)];
    out.push(style.list?"• "+[cells[0],cells[1],"Vencimento "+cells[2],"Competência "+cells[3],cells[4],cells[5]].join(" · "):"| "+cells.join(" | ")+" |");
   }
  }
 }
 const missing=(result.confirmedMemory||[]).filter(row=>!row.efetivado_em||row.valor==null);
 if(missing.length)out.push("","**Pagamentos confirmados com dados faltantes**",
  ...missing.map(row=>"• ✅ "+escape(row.favorecido)+" · "+(row.efetivado_em?br(row.efetivado_em):"Data não informada")+" · "+
    (row.valor==null?"Valor não informado":money(cents(row.valor)))));
 if(r.evidence.length)out.push("","**🗣️ Pagamentos informados em conversa**",
  "As declarações abaixo podem corresponder a baixas já listadas e não entram novamente no total.",...r.evidence.map(s=>"• "+s));
 if(r.historical.length)out.push("","**📄 Pagamentos em relatórios históricos**",
  "A coluna data distingue a baixa explícita da referência do documento. Estas linhas não foram somadas às baixas do cadastro e da Memória.",
  "| Data | Favorecido ou descrição | Valor | Fonte |","| --- | --- | ---: | --- |",
  ...r.historical.sort((a,b)=>a.date.localeCompare(b.date)).map(m=>"| "+[br(date(m.date))+(m.dateKind==="referencia"?" · referência":" · baixa"),
   escape(m.name),money(cents(m.amount)),escape(m.title)].join(" | ")+" |"));
 if(r.documents.length)out.push("","**Comprovantes e cupons conferidos**","Leitura documental. Os valores não são somados novamente às baixas registradas.",...r.documents.map(s=>"• "+s));
 if(r.unresolved.length)out.push("","**Registros fora do total**",...r.unresolved.map(s=>"• "+s));
 const pending=result.pendingConfirmations||[];
 if(pending.length)out.push("","**Aguardando confirmação pelo texto azul**",
  "Abra a mensagem original para confirmar.",...pending.map(action=>"• "+pendingPaymentLabel(action)));
 if(result.coverage?.length)out.push("","**Cobertura da consulta**",...result.coverage.map(x=>"• "+x.table+" · "+(x.read??0)+" registro(s) lido(s) · "+(x.complete?"concluída":"incompleta")));
 if(!r.complete)out.push("","⚠️ A busca ficou parcial. Fontes não concluídas · "+result.coverage.filter(x=>!x.complete).map(x=>x.table).join(", ")+". O total pode estar incompleto.");
 return out.join("\n").replace(/\n(?!\||• )(?=\*\*)/g,"\n\n");
}
