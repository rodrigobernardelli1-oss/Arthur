// Identifica títulos comerciais sem exigir o ID do usuário.
export const normalizeParty = value => String(value || "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const ignored = new Set("eu paguei pagamos pagou apgou pafuei pago paga pagos pagas quitado quitada quitei quitou baixa baixei baixado baixada registrar registre lancar lance baixar baixe boleto boletos conta contas pagamento pagamentos fornecedor favorecido vencimento vence vencido vencida dia dias data referente ref valor reais real r foi pela pelo para com em no na nos nas do da de dos das o a os as um uma ja este esta esse essa isso hoje ontem ate via banco pix financeiro titulo titulos nf nfe documento parcela numero n parcial parte original saldo transferencia nubank cresol cressol infinity infiniti caixa mercado dinheiro cheque pj pf por favor vencimentos referente ao aos referente a quitacao".split(" "));
function dateParts(day,month,year) {
  const d=Number(day),m=Number(month),y=year?Number(year):2000;
  const check=new Date(Date.UTC(y,m-1,d));
  if(check.getUTCFullYear()!==y || check.getUTCMonth()!==m-1 || check.getUTCDate()!==d)return null;
  const dm=String(d).padStart(2,"0")+"/"+String(m).padStart(2,"0");
  return {dayMonth:dm,iso:year?String(y)+"-"+dm.slice(3)+"-"+dm.slice(0,2):null};
}
export function paymentIdentity(message) {
  const text=String(message||"");
  const due=text.match(/(?:vencimento|vence(?:u)?|vencid[oa](?: em)?|venc\.?|referente (?:ao dia|a|à)|para o dia)\s*[: -]?\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/i);
  const paid=text.match(/(?:pagamento (?:em|dia)|pago (?:em|dia)|paga (?:em|dia)|paguei (?:em|dia)|baixa (?:em|dia))\s*[: -]?\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/i) || (!due && /^(?:eu\s+)?(?:paguei|pagou|pago|paga|quitei)\b/i.test(text) ? text.match(/\b(?:em|no dia|dia)\s+(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/i) : null);
  const dueDate=due?dateParts(due[1],due[2],due[3]):null;
  const paidDate=paid?dateParts(paid[1],paid[2],paid[3]):null;
  const amount=text.match(/R\$\s*([\d.]+,\d{2})/i);
  const doc=text.match(/\b(?:NF(?:e)?|documento|boleto|parcela)\s*(?:n[º°o.]\s*)?[:# -]?\s*(\d{1,})\b/i)?.[1]||null;
  const cleaned=text.replace(/R\$\s*[\d.,]+/gi," ")
    .replace(/\b(?:NF(?:e)?|documento|boleto|parcela)\s*(?:n[º°o.]\s*)?[:# -]?\s*\d+\b/gi," ")
    .replace(/\b\d{1,2}[\/.]\d{1,2}(?:[\/.]\d{4})?\b/g," ");
  const words=normalizeParty(cleaned).split(/\s+/).filter(w=>w.length>=2 && !ignored.has(w) && !/^\d+$/.test(w));
  return {words:[...new Set(words)],dateISO:dueDate?.iso||null,dayMonth:dueDate?.dayMonth||null,
    paymentDate:paidDate?.iso||null,document:doc,amount:amount?Number(amount[1].replace(/\./g,"").replace(",",".")):null,
    partial:/\bparcial(?:mente)?\b/i.test(text),normalized:normalizeParty(text)};
}
function distance(a,b) {
  let row=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)
    next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));row=next;}return row[b.length];
}
const close=(a,b)=>a===b || (a.length>=5 && b.length>=5 && Math.abs(a.length-b.length)<=1 && distance(a,b)<=1);
export function matchPaymentTitles(rows, identity) {
  if(!identity.words.length && !identity.document)return [];
  return rows.filter(row=>{
    const words=normalizeParty([row.favorecido,row.descricao].filter(Boolean).join(" ")).split(/\s+/);
    const matches=identity.words.filter(w=>words.some(v=>close(w,v)));
    const documentMatch=identity.document && String(row.documento||"").replace(/\D/g,"")===identity.document;
    if(identity.document && !documentMatch)return false;
    if(!documentMatch && (!matches.length || matches.length<Math.ceil(identity.words.length*0.7)))return false;
    const due=String(row.vencimento||"").slice(0,10);
    const dm=/^\d{4}-\d\d-\d\d$/.test(due)?due.slice(8,10)+"/"+due.slice(5,7):"";
    if(identity.dateISO ? due!==identity.dateISO : identity.dayMonth && dm!==identity.dayMonth)return false;
    // Até existir suporte transacional a baixas parciais, a proposta deve exigir conferência.
    if(identity.amount!=null && Number(row.valor)!==identity.amount)return false;
    return true;
  });
}
export function describePaymentTitle(row) {
  const due=/^\d{4}-\d\d-\d\d/.test(row.vencimento||"")?row.vencimento.slice(0,10).split("-").reverse().join("/"):"sem vencimento informado";
  const val=Number(row.valor).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
  return [row.favorecido||row.descricao,due,val,row.documento||null].filter(Boolean).join(" · ");
}

export function paymentFromReference(content,request){
 const q=String(request||"");
 if(!/\b(?:esse|essa|isso|anterior|selecionad[oa]|acima|referenciad[oa])\b/i.test(q) && !/^\/(?:baixar)\s*$/i.test(q))return "";
 const lines=String(content||"").split("\n").filter(l=>/R\$\s*[\d.]+,\d{2}/.test(l));
 const rows=lines.filter(l=>!/\b(?:total|subtotal|saldo)\b/i.test(l));
 if(rows.length!==1)return "";
 const text=rows[0].replace(/^[\s*#•\-🔎🟡✅|]+/u,"").replace(/\*+/g,"");
 const labeled=text.match(/(?:fornecedor|favorecido|boleto)\s*[:–-]\s*([^|·,;]+?)(?=\s+R\$|\s+vencimento|[|·,;]|$)/i);
 const name=(labeled?.[1]||text.replace(/^encontrei\s+/i,"").split(/\s*[|·]\s*|\s+R\$|\s+vencimento/i)[0]).trim();
 if(name.length<3 || /\d{2}\/\d{2}|^R\$|^(?:data|vencimento|pagamento)$/i.test(name))return "";
 const due=text.match(/\b(?:vencimento|venc\.?)\s*:?\s*(\d{1,2}\/\d{1,2}(?:\/\d{4})?)/i)?.[1]
   || text.match(/^[^|·]+\s*·\s*(\d{1,2}\/\d{1,2}(?:\/\d{4})?)\s*·/)?.[1];
 const document=paymentIdentity(text).document;
 const amount=text.match(/R\$\s*[\d.]+,\d{2}/)?.[0];
 const stated=q.match(/\b(?:hoje|ontem)\b|\b(?:dia|em)\s+\d{1,2}(?:\/\d{1,2}(?:\/\d{4})?)?/i)?.[0];
 const paid=text.match(/\b(?:pagamento|pag[oa]|baixa)\s+(?:efetivado\s+)?(?:em|dia)\s+(\d{1,2}\/\d{1,2}(?:\/\d{4})?)/i)?.[1];
 const when=stated||(paid?"em "+paid:"");
 return ["paguei",name,document?"documento "+document:"",amount,when,due?"vencimento "+due:""].filter(Boolean).join(" ");
}
