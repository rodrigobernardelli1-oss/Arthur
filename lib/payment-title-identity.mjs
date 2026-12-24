// Identificação de títulos por dados comerciais informados pelo usuário.
export const normalizeParty = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const ignored = new Set("paguei paguei pagamos pagou apgou pago paga pagos pagas quitado quitada quitei quitou baixa baixei baixado baixada registrar registre lancar lance baixar baixe boleto boletos conta contas pagamento pagamentos fornecedor favorecido vencimento vence vencido vencida vencidos vencidas dia dias data referente ref valor reais real r foi pela pelo para com em no na nos nas do da de dos das o a os as um uma ja este esta esse essa isso hoje ontem ate via banco pix financeiro titulo titulos nf nfe documento parcela numero n vencido vencida quito quitacao parcial parte original saldo".split(" "));
export function paymentIdentity(message) {
  const text=String(message||"");
  const normalized=normalizeParty(text);
  const due=text.match(/(?:vencimento|vence(?:u)?|vencid[oa](?: em)?|venc\.?|para o dia)\s*[: -]?\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/i);
  const dateISO=due && due[3] ? [due[3],due[2].padStart(2,"0"),due[1].padStart(2,"0")].join("-") : null;
  const dayMonth=due ? [due[1].padStart(2,"0"),due[2].padStart(2,"0")].join("/") : null;
  const amount=text.match(/R\$\s*([\d.]+,\d{2})/i);
  const doc=text.match(/\b(?:NF(?:e)?|documento|boleto|parcela)\s*(?:n[º°o.]\s*)?[:# -]?\s*(\d{2,})\b/i)?.[1]||null;
  const cleaned=text.replace(/R\$\s*[\d.,]+/gi," ").replace(/\b\d{1,2}[\/.]\d{1,2}(?:[\/.]\d{4})?\b/g," ").replace(/\b(?:NF(?:e)?|documento|boleto|parcela)\s*(?:n[º°o.]\s*)?[:# -]?\s*\d{2,}\b/gi," ");
  const words=normalizeParty(cleaned).split(/\s+/).filter(w=>w.length>=2 && !ignored.has(w) && !/^\d+$/.test(w));
  return {words:[...new Set(words)], dateISO, dayMonth, document:doc, amount:amount?Number(amount[1].replace(/\./g,"").replace(",",".")):null, normalized};
}
function editDistance(a,b) {
  let row=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));row=next;}return row[b.length];
}
export function matchPaymentTitles(rows, identity) {
  if(!identity.words.length && !identity.document)return [];
  const matches=[];
  for(const row of rows){
    const words=normalizeParty([row.favorecido,row.descricao].filter(Boolean).join(" ")).split(/\s+/);
    const matched=identity.words.filter(w=>words.some(v=>v===w || (w.length>=5 && Math.abs(v.length-w.length)<=1 && editDistance(w,v)<=1)));
    const docMatch=identity.document && String(row.documento||"").replace(/\D/g,"")===identity.document;
    if(!docMatch && (!matched.length || matched.length<Math.ceil(identity.words.length*0.7)))continue;
    const due=String(row.vencimento||"").slice(0,10);
    const dm=/^\d{4}-\d\d-\d\d$/.test(due)?due.slice(8,10)+"/"+due.slice(5,7):"";
    const dateMatch=identity.dateISO ? due===identity.dateISO : identity.dayMonth ? dm===identity.dayMonth : true;
    const amountMatch=identity.amount==null || Number(row.valor)===identity.amount;
    if(!dateMatch || !amountMatch || (identity.document && !docMatch))continue;
    matches.push(row);
  }
  return matches;
}
export function describePaymentTitle(row) {
  const due=/^\d{4}-\d\d-\d\d/.test(row.vencimento||"")?row.vencimento.slice(0,10).split("-").reverse().join("/"):"sem vencimento informado";
  const val=Number(row.valor).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
  return [row.favorecido||row.descricao,due,val,row.documento||null].filter(Boolean).join(" · ");
}
