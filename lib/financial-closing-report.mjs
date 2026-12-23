import {buildPaymentReport,cents,money} from "./payment-report.mjs";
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
 const paid=buildPaymentReport(result),out=["**Fechamento financeiro · "+br(result.query.from)+" a "+br(result.query.to)+"**",
  "**Pagamentos identificados** · "+paid.rows.length+" registro(s) · "+money(paid.total),
  "O total considera pagamentos com data e valor identificados. Referências sem data efetiva ficam separadas para conferência."];
 const raw=result.rows||[],dueFor=r=>{
  const matches=raw.filter(x=>iso(x.date)===r.date && clean(x.name||x.favorecido||x.descricao)===clean(r.name) && cents(x.valor)===r.value);
  const dues=[...new Set(matches.map(x=>iso(x.vencimento)).filter(Boolean))];return dues.length===1?dues[0]:"";
 };
 for(const [w,rows] of paid.groups){
  const start=w<result.query.from?result.query.from:w,end=shift(w,6)>result.query.to?result.query.to:shift(w,6);
  out.push("","**Semana · "+br(start)+" a "+br(end)+"**","","| Pagamento | Favorecido | Vencimento | Situação | Valor |","| --- | --- | --- | --- | ---: |");
  for(const r of rows){const due=dueFor(r);out.push("| "+[br(r.date),esc(r.name+(r.document?" · "+r.document:"")),br(due),punctuality(r.date,due),money(r.value)].join(" | ")+" |");}
  out.push("","**Subtotal da semana · "+money(rows.reduce((n,r)=>n+r.value,0))+"**");
 }
 if(paid.evidence.length||paid.documents.length||paid.unresolved.length){
  out.push("","**Referências para conciliação**","Não somadas novamente ao total.",
   ...[...paid.evidence,...paid.documents,...paid.unresolved].map(x=>"- "+esc(x)));
 }
 if(includeOpen){
  const all=openSources.flatMap(s=>s.rows||[]);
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
  out.push("","**Contas em aberto**","Títulos com vencimento no período, conforme o status cadastrado. Confira eventuais baixas posteriores.",
   "","| Vencimento | Favorecido | Documento | Situação | Valor |","| --- | --- | --- | --- | ---: |");
  for(const r of open)out.push("| "+[br(iso(r.vencimento)),esc(r.favorecido||r.fornecedor||r.descricao),esc(r.documento)||"—","🟡 "+esc(r.status),money(cents(r.valor))].join(" | ")+" |");
  out.push("","**Total em aberto identificado · "+money(open.reduce((n,r)=>n+cents(r.valor),0))+"**");
  if(review.length)out.push("","Há "+review.length+" título(s) em aberto com dados a conferir.");
  if(openSources.some(s=>!s.complete))out.push("⚠️ A consulta de contas em aberto ficou parcial.");
 }
 if(!paid.complete)out.push("","⚠️ A busca de pagamentos ficou parcial. Fontes não concluídas · "+(result.coverage||[]).filter(x=>!x.complete).map(x=>x.table).join(", ")+".");
 if(!paid.rows.length&&!paid.evidence.length&&!paid.documents.length&&!paid.unresolved.length)
  out.push("","Nenhuma baixa com data e valor confirmados foi localizada nas fontes consultadas.");
 return out.join("\n");
}
export async function runClosingReport(db,user,intent,scanPayments,progress){
 const [payments,open]=await Promise.all([
  scanPayments(db,user,{from:intent.from,to:intent.to,mode:"paid",terms:[]},progress),
  intent.includeOpen?scanClosingOpen(db,intent):Promise.resolve([])
 ]);
 return renderClosingReport(payments,open,intent.includeOpen);
}
