import {normalizeParty} from "./payment-title-identity.mjs";
import {cents,money} from "./payment-report.mjs";

export const supplierCategories=["Papel","Combustível","Transportadora/Frete","Embalagem","Serviços","Outros"];
const cnpjPattern=/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/;
export function supplierFromText(text){
  const value=String(text||"");
  const name=value.match(/(?:^|\n)[ \t]*(?:[-•]|🚚)?[ \t]*\*{0,2}(?:nome do fornecedor|fornecedor|favorecido|emitente)\*{0,2}[ \t]*:[ \t]*\*{0,2}([^\n|;,]{2,100})/i)?.[1]
    || value.match(/^(?:cadastre|cadastrar|salve|salva|salvar|registre|registrar)\s+(?:(?:o|um|novo)\s+)?fornecedor\s*[:–-]?\s+([^\n|;,]{2,100})/i)?.[1]
    || value.match(/^(?:a empresa\s+)?(.{2,100}?)\s+(?:e|é)\s+(?:nosso |nossa |um |uma )?fornecedor(?:a)?\b/i)?.[1];
  if(!name)return null;
  const nome=name.split(/\s+(?:CNPJ|categoria|razão social|nome fantasia)\b|\s+·\s+/i)[0].replace(/\*+/g,"").trim();
  if(nome.length<2 || /^(?:nao identificado|a confirmar|desconhecido|dados insuficientes)$/i.test(normalizeParty(nome)))return null;
  const rawCnpj=value.match(cnpjPattern)?.[0]||"";
  const category=value.match(/(?:^|\n)\s*(?:[-•]\s*)?\*{0,2}categoria\*{0,2}\s*:\s*([^\n|]+)/i)?.[1]
    || value.match(/\bfornecedor(?:a)?\s+de\s+(papel|combust[ií]vel|embalagens?|servi[cç]os?|frete)\b/i)?.[1];
  const aliases={"papel":"Papel","combustivel":"Combustível","transportadora":"Transportadora/Frete","frete":"Transportadora/Frete","embalagens":"Embalagem","servico":"Serviços","outro":"Outros"};
  const categoria=supplierCategories.find(c=>normalizeParty(c)===normalizeParty(category))||aliases[normalizeParty(category)]||"";
  const razao_social=value.match(/(?:^|\n)\s*(?:[-•]\s*)?\*{0,2}(?:razão social|nome fantasia)\*{0,2}\s*:\s*([^\n|]{2,160})/i)?.[1]?.trim()||"";
  return {nome,razao_social,cnpj:rawCnpj.replace(/\D/g,""),categoria};
}
export async function findSupplier(db,{nome,cnpj}){
  const {data,error}=await db.rpc("arthur_buscar_fornecedor",{p_nome:nome,p_cnpj:cnpj||""});
  return {records:Array.isArray(data)?data:[],error};
}
export function supplierQueryName(message){
  const q=String(message||"").trim();
  if(!/\b(?:quanto|pagamentos|em aberto|saldo|fornece|fornecem|cadastro|dados|o que)\b/i.test(q))return "";
  return (q.match(/\bfornecedor\s*[:–-]?\s+([^?\n,]+?)(?=\s+(?:fornece|no per[ií]odo|em aberto|quanto|e quanto|em \w+|de \d)|[?,]|$)/i)?.[1]
    || q.match(/\b(?:paguei|pagamos|pago|devemos|devo)\s+(?:a[o]?\s+|para\s+)([^?\n,]+?)(?=\s+(?:no per[ií]odo|em \w+|e quanto)|[?,]|$)/i)?.[1]||"").trim();
}
export function renderSupplierLedger(supplier,rows,legacy,range){
  const total=(items)=>money(items.reduce((n,r)=>n+(cents(r.valor)??0),0));
  const payments=rows.filter(r=>r.status==="pago" && r.data_movimento && r.data_movimento!=="1999-12-31" &&
    (!range.from || (r.data_movimento>=range.from && r.data_movimento<=range.to)));
  const open=rows.filter(r=>!r.titulo_origem_id && ["aberto","confirmado"].includes(r.status));
  const date=s=>s&&s!=="1999-12-31"?s.split("-").reverse().join("/"):"Data a confirmar";
  const safe=s=>String(s||"").replace(/[\r\n|]/g," ");
  const out=[`**🚚 ${safe(supplier.nome)}**`,safe(supplier.razao_social),supplier.categoria,
    "**Pago "+(range.from?date(range.from)+" a "+date(range.to):"nos registros vinculados")+" · "+total(payments)+"**",
    "**Em aberto nos registros vinculados · "+total(open)+"**"];
  if(payments.length+open.length){
    out.push("| Documento | Data | Situação | Valor |","| --- | --- | --- | ---: |");
    for(const r of [...payments,...open])out.push("| "+[safe(r.documento||r.descricao),date(r.status==="pago"?r.data_movimento:r.vencimento),r.status,total([r])].join(" | ")+" |");
  }
  if(legacy.length)out.push("🔎 "+legacy.length+" título(s) antigo(s) com nome compatível precisam de vínculo. Valores fora dos totais.");
  if(rows.some(r=>r.status==="pago" && (!r.data_movimento || r.data_movimento==="1999-12-31")))out.push("🔎 Há baixas vinculadas com data a confirmar.");
  const lines=out.filter(Boolean);
  return lines.map((line,i)=>line.startsWith("|")&&lines[i-1]?.startsWith("|")?"\n"+line:"\n\n"+line).join("").trim();
}
