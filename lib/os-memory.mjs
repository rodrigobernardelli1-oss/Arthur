const normalize=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const weekday="(?:seg|ter|qua|qui|sex|s[aá]b|dom)";
const product="(?:sacola|caixa|pasta|impresso|adesivo|cart[aã]o|embalagem|ipanema|rider|etiqueta|envelope|bloco|folder)";
export const osNumber=value=>/^\d{3,9}$/.test(String(value||""))?String(value).padStart(6,"0"):"";

export function ordersInPdf(text){
 const rows=new Map();
 const original=String(text||"");
 const blocks=[...original.matchAll(/^\s*(?:OS|Ordem de servi[cç]o)\s*:\s*(\d{3,9})\s*$/gim)];
 const field=(block,re)=>block.match(re)?.[1]?.trim()||null;
 for(const [i,block] of blocks.entries()){
  const body=original.slice(block.index+block[0].length,blocks[i+1]?.index??original.length);
  const cliente=field(body,/^\s*Cliente\s*:\s*([^\r\n]+)/im);
  if(!cliente)continue;
  const entrega=field(body,/^\s*Entrega prevista\s*:\s*(\d{2}\/\d{2}\/\d{4})/im);
  const quantidade=field(body,/^\s*Qtd\.?(?:\s+aberta)?\s*:\s*([\d.]+)/im);
  const valor=field(body,/^\s*Valor(?: base)?(?: \(R\$\))?\s*:\s*R\$\s*([\d.]+,\d{2})/im);
  const numero=osNumber(block[1]);
  rows.set(numero,{numero,cliente,descricao:field(body,/^\s*Produto\s*:\s*([^\r\n]+)/im),
   entrega:entrega?.split("/").reverse().join("-")||null,quantidade:quantidade?Number(quantidade.replace(/\./g,"")):null,
   valor:valor?Number(valor.replace(/\./g,"").replace(",",".")):null});
 }
 for(const raw of String(text||"").split(/\r?\n/)){
  const line=raw.replace(/\*\*/g,"").replace(/\|/g,"  ").trim();
  const m=line.match(new RegExp("^(?:OS\\s+)?(\\d{5,9})\\s+(.+?)\\s+(?:(\\d{2}/\\d{2}/\\d{4})(?:\\s*[·-]?\\s*"+weekday+"\\.?)?|A apurar)\\s+([\\d.]+|A apurar)\\s+R\\$\\s*([\\d.]+,\\d{2})","i"));
  if(!m)continue;
  const split=m[2].split(/\s{2,}/).filter(Boolean);
  const fields=split.length>=2?[split[0],split.slice(1).join(" ")]:m[2].match(new RegExp("^(.+?)\\s+("+product+"\\b.*)$","i"))?.slice(1);
  if(!fields||!fields[0].trim())continue;
  const numero=osNumber(m[1]);
  rows.set(numero,{numero,cliente:fields[0].trim(),descricao:fields[1].trim(),entrega:m[3]?.split("/").reverse().join("-")||null,
   quantidade:/^\d/.test(m[4])?Number(m[4].replace(/\./g,"")):null,valor:Number(m[5].replace(/\./g,"").replace(",","."))});
 }
 return [...rows.values()];
}

export function ordersInMessage(message,productionFolder=false){
 const text=normalize(message);
 if(/\?|\b(?:nao|simule|exemplo|excluir|exclua|cancele|entregue|retire|dar baixa)\b/.test(text))return [];
 if(!/\b(?:lancei|lance|registrei|registre|cadastrei|cadastre|abri|nova|salve|salva|inclua|incluir)\b/.test(text)&&
  !(productionFolder&&/^\s*(?:os|ordem de servico)\s*[:#-]?\s*\d{3,9}\s+(?:[-–—·]|cliente)/.test(text)))return [];
 return [...String(message).matchAll(/\b(?:OS|ordem de servi[cç]o)\s*[:#nº°.-]*\s*(\d{3,9})\b([^\n]*)/gi)].map(match=>{
  const suffix=match[2].trim();
  const customer=suffix.match(/(?:^|\b)cliente\s*[:=-]?\s*([^,;|—\n]+)/i)?.[1]||
    suffix.match(/^[-–—·:]\s*([^;|—\n]+)/)?.[1];
  return {numero:osNumber(match[1]),cliente:customer?.trim()||null};
 });
}

export function orderProposals(message,attachments,productionFolder){
 const rows=new Map();
 for(const file of attachments.filter(file=>file.mimeType==="application/pdf")){
  const context=normalize([file.filename,file.documentText].join(" "));
  if(!productionFolder&&!/\b(?:producao consolidada|ordens? em producao|ordens? de servico|pedidos? em producao|producao e os)\b/.test(context))continue;
  for(const row of ordersInPdf(file.documentText))rows.set(row.numero,{...row,bucket:file.storageBucket,caminho:file.storagePath});
 }
 for(const row of ordersInMessage(message,productionFolder))if(!rows.has(row.numero))rows.set(row.numero,row);
 return [...rows.values()];
}
