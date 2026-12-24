// Consulta curta para perguntas sobre a situação atual de títulos específicos.
const normalize = value => String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const generic = new Set("qual quais esta estao ficou fica ainda ja foi foram pago pagos paga pagas paguei pagou pagamos quitado quitada quitei quitou baixado baixada baixa baixei aberto aberta abertos abertas devo deve devendo divida dividas pendente pendentes situacao status financeiro financeira conta contas boleto boletos fornecedor fornecedores pagamento pagamentos lancamento lancamentos hoje ontem mesmo dinheiro banco valor valores nota fiscal vencimento venceu confirmar confirmado confirmada empresa empresas por favor sobre como quanto documento".split(" "));
export function paymentStatusTerms(terms) {
  return [...new Set(terms.map(normalize).filter(t=>/^[a-z]{4,}$/.test(t) && !generic.has(t)))].slice(0,4);
}
export async function currentPaymentStatus(db,message,terms) {
  const text=normalize(message);
  if(!/\b(?:pago|paga|pagou|paguei|quitado|quitada|quitei|quitou|baixado|baixada|devendo|devo|em aberto|situacao|status|pendente)\b/.test(text))return null;
  if(/\b(?:registre|registrar|lance|lancar|baixe|baixar|integrar|comprovante|paguei|quitei|pagou)\b/.test(text) && !text.includes("?"))return null;
  const subjects=paymentStatusTerms(terms);
  if(!subjects.length)return null;
  const aliases=t=>t==="mycaty" ? ["mycaty","micaty"] : [t];
  const variants=[...new Set(subjects.flatMap(aliases))];
  const filter=variants.flatMap(t=>["favorecido","descricao"].map(c=>c+".ilike.%"+t+"%")).join(",");
  let query=db.from("financeiro_lancamentos")
    .select("id,tipo,descricao,favorecido,documento,vencimento,valor,status,data_movimento,conta_bancaria,titulo_origem_id,valor_original",{count:"exact"})
    .or(filter).in("tipo",["conta_pagar","salario","retirada"]).neq("status","cancelado");
  const due=text.match(/\b(?:vencimento|vence|vencida? em|vencid[oa] em)\s*(?:em|de|:|-)?\s*(\d{2})\/(\d{2})\/(\d{4})\b/);
  if(due) query=query.eq("vencimento",due[3]+"-"+due[2]+"-"+due[1]);
  const amount=text.match(/r\$\s*([\d.]+,\d{2})/);
  if(amount) query=query.eq("valor",Number(amount[1].replace(/\./g,"").replace(",",".")));
  const {data,error,count}=await query.order("id").limit(100);
  if(error || !data?.length)return null;
  const doc=text.match(/\b(?:nf|nfe|documento)\s*[:#º-]?\s*(\d{3,})\b/)?.[1];
  const rows=data.filter(r=>!doc || String(r.documento||"").replace(/\D/g,"").includes(doc) || normalize(r.descricao).includes("nf "+doc));
  if(!rows.length)return null;
  const date=v=>v!=="1999-12-31"&&/^\d{4}-\d\d-\d\d/.test(v||"")?v.slice(0,10).split("-").reverse().join("/"):"data a confirmar";
  const money=v=>Number(v).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
  const lines=rows.map(r=>"| "+String(r.favorecido||r.descricao).split("|").join(" ")+" | "+(r.documento||"—")+" | "+date(r.vencimento)+" | "+money(r.valor)+" | "+(r.status==="pago"?(r.titulo_origem_id?"✅ Baixa parcial em ":"✅ Pago em ")+date(r.data_movimento)+(r.conta_bancaria?" · "+r.conta_bancaria:""):(r.valor_original?"🟡 Saldo em aberto de "+money(r.valor_original)+" original":"🟡 Em aberto"))+" |");
  return "**Situação no financeiro**\n\n| Favorecido | Documento | Vencimento | Valor | Situação |\n|---|---|---|---:|---|\n"+lines.join("\n")+
    (count>data.length?"\n\nA consulta retornou apenas parte dos títulos.":"")+"\n\nReferência · lançamentos financeiros atuais. Cada título mantém sua própria baixa.";
}
