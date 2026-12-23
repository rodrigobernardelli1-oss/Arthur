// Leitura de fechamentos históricos importados, preservando a data e a origem.
import {cents,money} from "./payment-report.mjs";
const months=["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const clean=s=>norm(s).replace(/[^a-z0-9]+/g," ").trim();
const esc=s=>String(s||"").replace(/[|\r\n]/g," ").trim();
const weekday="(?:seg|ter|qua|qui|sex|s[aá]b|dom)\\.";
const date="\\d{2}/\\d{2}\\s*·\\s*"+weekday;
const rowStart=new RegExp("("+date+"|A conferir)\\s+(À vista|A conferir|"+date+")\\s+","giu");
const headers=[
 ["before","Pagos em outubro com dia a conferir"],
 ["paid","Pagamentos de outubro"],
 ["later","Baixas posteriores de outubro"],
 ["undated","Pagos com data efetiva a confirmar"],
 ["open","Em aberto para pagamento"],
 ["review","Conferências no outro agente"]
];
function parseSection(text,year,kind){
 const matches=[...text.matchAll(rowStart)],out=[];
 for(let i=0;i<matches.length;i++){
  const m=matches[i],end=matches[i+1]?.index??text.length;
  let body=text.slice(m.index+m[0].length,end)
   .split(/MEGA SUL\s*\/\s*FINANCEIRO|\d{2}\/\d{2}\s+a\s+\d{2}\/\d{2}\s*\|/i)[0].trim();
  const amounts=[...body.matchAll(/R\$\s*([\d.]+,\d{2})/g)];
  if(!amounts.length)continue;
  const amount=amounts.at(-1),value=cents(amount[1]);
  if(value===null)continue;
  const detail=body.slice(0,amount.index).trim();
  if(!/\bpago\b|\bbaixa\b|vencid|conferir|pendente/i.test(detail))continue;
  const label=detail.split(/\s+Pago\b|\s+Vencido\b|\s+Baixa a conferir/i)[0].trim();
  if(!label)continue;
  const first=m[1].match(/\d{2}\/\d{2}/)?.[0]||"";
  const due=m[2].match(/\d{2}\/\d{2}/)?.[0]||(m[2]==="À vista"?"À vista":"A conferir");
  const iso=first?year+"-"+first.slice(3,5)+"-"+first.slice(0,2):"";
  out.push({kind,date:iso,due,label:esc(label),detail:esc(detail.slice(label.length)),value});
 }
 return out;
}
function parseOpenSection(text,year){
 const re=new RegExp("("+date+")\\s+(?!À vista|A conferir|"+date+")","giu");
 const matches=[...text.matchAll(re)],out=[];
 for(let i=0;i<matches.length;i++){
  const m=matches[i],body=text.slice(m.index+m[0].length,matches[i+1]?.index??text.length)
    .split(/MEGA SUL\s*\/\s*FINANCEIRO/i)[0].trim();
  const amounts=[...body.matchAll(/R\$\s*([\d.]+,\d{2})/g)];
  if(!amounts.length || !/conferir|vencid|aberto|pendente/i.test(body))continue;
  const a=amounts.at(-1),v=cents(a[1]);if(v===null)continue;
  const detail=body.slice(0,a.index).trim(),label=detail.split(/\s+Vencido|\s+Baixa a conferir|\s+Relação original/i)[0];
  const d=m[1].slice(0,5);
  out.push({kind:"open",date:"",due:d+"/"+year,label:esc(label),detail:esc(detail.slice(label.length)),value:v});
 }
 return out;
}
export function parseClosingDocument(doc,query){
 const year=query.from.slice(0,4),month=Number(query.from.slice(5,7)),name=months[month-1];
 if(!name)return null;
 const txt=String(doc.conteudo||"").replace(/\s+/g," ");
 const n=norm(txt),monthNorm=norm(name);
 const markers=[
  ["before",new RegExp("Pagos em "+name+" com dia a conferir","i")],
  ["paid",new RegExp("Pagamentos de "+name+"\\b","i")],
  ["later",new RegExp("Baixas posteriores de "+name+"\\b","i")],
  ["undated",/Pagos com data efetiva a confirmar/i],
  ["open",/Em aberto para pagamento/i],
  ["review",/Conferências no outro agente/i]
 ];
 // Títulos repetidos no resumo não iniciam as seções de detalhe.
 const detailStart=markers[0][1].exec(txt)?.index ?? markers[1][1].exec(txt)?.index;
 if(detailStart===undefined)return null;
 const detailText=txt.slice(detailStart);
 const positions=markers.map(([kind,re])=>{const m=re.exec(detailText);return m?{kind,start:detailStart+m.index,end:detailStart+m.index+m[0].length}:null}).filter(Boolean).sort((a,b)=>a.start-b.start);
 if(!positions.some(p=>p.kind==="paid")||!n.includes(monthNorm))return null;
 const rows=[];
 for(let i=0;i<positions.length;i++){
  const p=positions[i],end=positions[i+1]?.start??txt.length;
  if(p.kind==="review")continue;
  if(p.kind==="open")rows.push(...parseOpenSection(txt.slice(p.end,end),year));
  else rows.push(...parseSection(txt.slice(p.end,end),year,p.kind));
 }
 if(!rows.length)return null;
 const summary=[];
 const summaryPatterns=[
  ["Pagamentos atribuídos ao mês",new RegExp("Pagamentos atribuídos a "+name+"\\s+([^]*?R\\$\\s*[\\d.]+,\\d{2})","i")],
  ["Contas do mês pagas depois",/Contas de [a-zç]+ pagas depois\s+([^]*?R\$\s*[\d.]+,\d{2})/i],
  ["Pagos com data efetiva a confirmar",/Pagos com data efetiva a confirmar\s+([^]*?R\$\s*[\d.]+,\d{2})/i],
  ["Vencimentos sem baixa localizada",/Vencimentos sem baixa localizada\s+([^]*?R\$\s*[\d.]+,\d{2})/i]
 ];
 const summaryText=txt.match(/Resumo para conferência([^]*?)Pago \/ em dia/i)?.[1]||"";
 for(const [label,re] of summaryPatterns){const m=re.exec(summaryText);if(m&&m[1].length<300)summary.push(label+" · "+esc(m[1]));}
 const reviewMarker=positions.find(p=>p.kind==="review");
 const review=reviewMarker?txt.slice(reviewMarker.end).replace(/MEGA SUL\s*\/\s*FINANCEIRO[^]*?Página \d+ /gi," "):"";
 return {rows,summary,review,title:doc.titulo,id:doc.id,partial:/total (?:de [a-zç]+ )?e parcial|total de [a-zç]+ e parcial/i.test(n)};
}
export async function findClosingDocuments(db,query){
 const month=Number(query.from.slice(5,7)),year=query.from.slice(0,4),name=months[month-1];
 if(!name || query.from.slice(0,7)!==query.to.slice(0,7) || !query.from.endsWith("-01"))return [];
 const end=new Date(Date.UTC(Number(year),month,0)).getUTCDate();
 if(!query.to.endsWith("-"+end))return [];
 const {data,error}=await db.from("arthur_base_conhecimento").select("id,titulo,conteudo,criado_em")
  .eq("empresa_id","MEGA_SUL").eq("ativo",true).ilike("titulo","%fechamento%")
  .ilike("titulo","%"+year+"%").order("criado_em",{ascending:false}).limit(100);
 if(error)return [];
 return (data||[]).filter(d=>norm(d.titulo).includes(norm(name))).map(d=>parseClosingDocument(d,query)).filter(Boolean).slice(0,1);
}
export function renderClosingDocument(doc,operational,query,includeOpen){
 const sections=[["paid","Pagamentos atribuídos ao mês"],["before","Pagamentos no mês com dia a conferir"],
  ["later","Contas do mês pagas posteriormente"],["undated","Pagos com data efetiva a confirmar"],["open","Títulos sem baixa localizada"]];
 const out=["**Fechamento financeiro · "+query.from.split("-").reverse().join("/")+" a "+query.to.split("-").reverse().join("/")+"**",
  "Fonte recuperada · "+esc(doc.title)+". Os valores abaixo seguem a posição e as ressalvas do fechamento original."];
 if(doc.partial)out.push("O fechamento original informa cobertura parcial. Os totais apresentados são das linhas recuperadas.");
 if(doc.summary?.length)out.push("","**Resumo declarado no fechamento original**",...doc.summary.map(s=>"- "+s));
 for(const [kind,label] of sections){
  if(kind==="open"&&!includeOpen)continue;
  const rows=doc.rows.filter(r=>r.kind===kind);
  if(!rows.length)continue;
  out.push("","**"+label+" · "+money(rows.reduce((s,r)=>s+r.value,0))+" · linhas recuperadas**","","| Data de referência | Vencimento | Favorecido e observações | Valor |","| --- | --- | --- | ---: |");
  for(const r of rows)out.push("| "+[r.date?r.date.split("-").reverse().slice(0,2).join("/"):"A conferir",r.due,esc(r.label+" · "+r.detail),money(r.value)].join(" | ")+" |");
 }
 if(doc.review){
  const review=doc.review.split(/(?=E\d{3}\s*·)/).map(s=>s.trim()).filter(Boolean);
  out.push("","**Conferências e ressalvas do fechamento original**",...review.map(s=>"- "+esc(s)));
 }
 const rows=operational?.rows||[];
 const unmatched=rows.filter(r=>{
  const v=cents(r.valor),n=clean(r.name||r.favorecido||r.descricao);
  return !doc.rows.some(d=>d.value===v && (clean(d.label).includes(n)&&n.length>=4) &&
   (!d.date || d.date===r.date || d.kind==="undated"));
 });
 if(unmatched.length)out.push("","**Baixas adicionais para conciliar**","Podem corresponder a títulos do fechamento. Não foram somadas novamente.",
  ...unmatched.map(r=>"- "+esc(r.date)+" · "+esc(r.name||r.favorecido||r.descricao)+" · "+money(cents(r.valor)||0)));
 if(operational&&!operational.complete)out.push("","⚠️ A consulta operacional complementar ficou parcial.");
 return out.join("\n");
}
