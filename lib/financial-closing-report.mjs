import {buildPaymentReport,cents,money,renderPaymentReport} from "./payment-report.mjs";
const norm=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const clean=s=>norm(s).replace(/[^a-z0-9]+/g," ").trim();
const esc=s=>String(s??"").replace(/[|\r\n]/g," ").trim();
const iso=v=>{
 if(!v)return "";
 const s=String(v),b=s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
 const d=b?b[3]+"-"+b[2]+"-"+b[1]:s.slice(0,10);
 return /^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d+"T12:00:00Z"))&&new Date(d+"T12:00:00Z").toISOString().slice(0,10)===d?d:"";
};
const br=d=>d?d.split("-").reverse().join("/"):"A confirmar";
const day=d=>["dom.","seg.","ter.","qua.","qui.","sex.","sáb."][new Date(d+"T12:00:00Z").getUTCDay()];
const shift=(d,n)=>{const x=new Date(d+"T12:00:00Z");x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};
const week=d=>shift(d,-((new Date(d+"T12:00:00Z").getUTCDay()+1)%7));
function punctuality(d,due){
 if(!due||!d)return "🔎 Vencimento a conferir";
 const n=Math.round((Date.parse(d+"T12:00:00Z")-Date.parse(due+"T12:00:00Z"))/86400000);
 return n>0?"✅ Pago · "+n+" dia(s) de atraso":n<0?"✅ Pago · "+(-n)+" dia(s) antecipado":"✅ Pago em dia · 0 dias de atraso";
}
export async function scanClosingOpen(db,q,budget=45000){
 const deadline=Date.now()+budget;
 const tables=["financeiro_lancamentos","contas_pagar"];
 return Promise.all(tables.map(async table=>{
  const rows=[];let offset=0;
  try{
   while(Date.now()<deadline){
    const fields=table==="financeiro_lancamentos"?"id,tipo,descricao,favorecido,documento,vencimento,data_movimento,valor,status,conta_bancaria":"id,fornecedor,documento,vencimento,valor,status,observacao,forma_pagamento";
    const {data,error}=await db.from(table).select(fields).gte("vencimento",q.from).lte("vencimento",q.to)
      .order("id").range(offset,offset+499).abortSignal(AbortSignal.timeout(Math.max(1000,deadline-Date.now())));
    if(error)return {table,rows,complete:false};
    for(const r of data||[]){
     if(table==="financeiro_lancamentos"&&!["conta_pagar","salario","retirada"].includes(r.tipo))continue;
     rows.push({...r,source:table});
    }
    if((data||[]).length<500)return {table,rows,complete:true};
    offset+=data.length;
   }
  }catch{}
  return {table,rows,complete:false};
 }));
}
export function renderClosingReport(result,openSources=[],includeOpen=false){
 // Trechos de mensagens e nomes de anexos não constituem baixas.
 const paid=buildPaymentReport({...result,mentions:[],undated:[],pendingDocuments:[],reviewedDocuments:[]});
 const out=["**Fechamento financeiro · "+br(result.query.from)+" a "+br(result.query.to)+"**"];
 if(paid.rows.length)out.push("**Pagamentos identificados** · "+paid.rows.length+" registro(s) · "+money(paid.total),
  "O total considera as baixas com data e valor identificados nos cadastros.");
 else out.push("**Nenhuma baixa com data e valor foi identificada nos cadastros consultados.**",
  "Isso não confirma ausência de pagamentos no período. Os registros históricos precisam ser conciliados com o fechamento original.");
 const raw=result.rows||[],dueFor=r=>{
  const matches=raw.filter(x=>iso(x.date)===r.date && clean(x.name||x.favorecido||x.descricao)===clean(r.name) && cents(x.valor)===r.value);
  const dues=[...new Set(matches.map(x=>iso(x.vencimento)).filter(Boolean))];return dues.length===1?dues[0]:"";
 };
 for(const [w,rows] of paid.groups){
  const start=w<result.query.from?result.query.from:w,end=shift(w,6)>result.query.to?result.query.to:shift(w,6);
  out.push("","**Semana · "+br(start)+" a "+br(end)+"**","","| Pagamento | Favorecido | Vencimento | Situação | Valor |","| --- | --- | --- | --- | ---: |");
  for(const r of rows){const due=dueFor(r);out.push("| "+[br(r.date)+" "+day(r.date),esc(r.name+(r.document?" · "+r.document:"")),br(due),punctuality(r.date,due),money(r.value)].join(" | ")+" |");}
  out.push("","**Subtotal da semana · "+money(rows.reduce((n,r)=>n+r.value,0))+"**");
 }
 const confirmedWithMissing=(result.confirmedMemory||[]).filter(row=>!row.efetivado_em||row.valor==null);
 if(confirmedWithMissing.length)out.push("","**Pagamentos confirmados com dados faltantes**",
  ...confirmedWithMissing.map(row=>"• ✅ "+esc(row.favorecido)+" · "+(row.efetivado_em?br(row.efetivado_em):"Data não informada")+" · "+
   (row.valor==null?"Valor não informado":money(cents(row.valor)))));
 const pending=buildPaymentReport(result).unresolved;
 if(pending.some(x=>x.startsWith("Possível duplicidade")||x.includes("Data não confirmada")))
  out.push("","🔎 Há registros com data ou vínculo a conferir. Eles ficaram fora do total.");
 const references=(result.mentions||[]).filter(m=>m.dateKind==="pagamento" &&
   /^(?:pagamentos|contas a pagar)/i.test(norm(m.title)) &&
   /[a-zA-ZÀ-ÿ]{3,}.*R\$\s*[\d.]+,\d{2}/.test(m.text||"") &&
   !/^(?:total|saldo|divida|percentual|resumo)/.test(norm(m.text)));
 const unique=[...new Map(references.filter(m=>m.date>=result.query.from&&m.date<=result.query.to)
   .map(m=>[clean(m.text)+"|"+m.date,m])).values()];
 if(unique.length)out.push("","**Referências históricas a conciliar**",
  "Os valores abaixo ainda não foram somados às baixas do cadastro.",
  ...unique.map(m=>"- "+br(m.date)+" · "+esc(m.text)));
 if(includeOpen){
  const paidIds=new Set((result.confirmedMemory||[]).filter(r=>!r.parcial&&r.financeiro_id!=null).map(r=>String(r.financeiro_id)));
  const all=openSources.flatMap(s=>s.rows||[]).filter(r=>r.source!=="financeiro_lancamentos"||!paidIds.has(String(r.id)));
  const name=r=>clean(r.favorecido||r.fornecedor||r.descricao);
  const same=(a,b)=>name(a)&&name(a)===name(b)&&cents(a.valor)!==null&&cents(a.valor)===cents(b.valor)&&
    ((clean(a.documento)&&clean(a.documento)===clean(b.documento)) || (!a.documento&&!b.documento&&iso(a.vencimento)===iso(b.vencimento)));
  const open=[],review=[];
  for(const r of all){
   const st=norm(r.status);
   if(!/\b(?:aberto|aberta|pendente|vencido|vencida|atrasado|atrasada|programado|programada)\b/.test(st)||/pago|paga|quitad|baixad|cancelad|nao /.test(st))continue;
   const other=all.filter(x=>x.source!==r.source&&same(r,x));
   if(other.some(x=>/pago|paga|quitad|baixad|liquidad/.test(norm(x.status))))continue;
   if(other.length && r.source==="contas_pagar")continue;
   if(cents(r.valor)===null||!iso(r.vencimento)){review.push(r);continue;}
   open.push(r);
  }
  open.sort((a,b)=>iso(a.vencimento).localeCompare(iso(b.vencimento))||name(a).localeCompare(name(b)));
  out.push("","**Contas em aberto**","Títulos com vencimento no período, conforme o status cadastrado. Baixas posteriores podem alterar essa posição.");
  if(open.length){
   out.push("","| Vencimento | Favorecido | Documento | Situação | Valor |","| --- | --- | --- | --- | ---: |");
   for(const r of open)out.push("| "+[br(iso(r.vencimento)),esc(r.favorecido||r.fornecedor||r.descricao),esc(r.documento)||"—","🟡 "+esc(r.status),money(cents(r.valor))].join(" | ")+" |");
   out.push("","**Total em aberto identificado · "+money(open.reduce((n,r)=>n+cents(r.valor),0))+"**");
  } else out.push("Nenhum título em aberto foi identificado nos cadastros consultados para esse período.");
  if(review.length)out.push("","Há "+review.length+" título(s) em aberto com dados a conferir.");
  if(openSources.some(s=>!s.complete))out.push("⚠️ A consulta de contas em aberto ficou parcial.");
 }
 if(!paid.complete)out.push("","⚠️ A busca de pagamentos ficou parcial. Fontes não concluídas · "+(result.coverage||[]).filter(x=>!x.complete).map(x=>x.table).join(", ")+".");
 return out.join("\n");
}
export async function runClosingReport(db,user,intent,scanPayments,progress,style){
 const [payments,open]=await Promise.all([
  scanPayments(db,user,{from:intent.from,to:intent.to,mode:"paid",terms:[]},progress),
  intent.includeOpen?scanClosingOpen(db,intent):Promise.resolve([])
 ]);
 return intent.includeOpen
  ? renderClosingReport({...payments,mentions:[]},open,true)
  : renderPaymentReport({...payments,mentions:[]},style);
}

