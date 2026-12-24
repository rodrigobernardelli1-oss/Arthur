import {unconfirmedPaymentActions,pendingPaymentLabel} from "./payment-report.mjs";
import {findConfirmedPaymentMemory,mergeConfirmedPayments,noticeDetails} from "./confirmed-payment-memory.mjs";
import {paymentReportEntries} from "./payment-report-document.js";
// Varredura paginada de baixas e relatos de pagamento. Datas de baixa, vencimento
// e comunicação são mantidas separadas.
const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const paid = /\b(?:paguei|pagamos|pagou|pago|paga|quitad[oa]|quitei|quitou|baixad[oa]|baixei|baixou|liquidad[oa]|liquidei)\b/i;
const future = /\b(?:nao|nunca|ainda nao|vou|vamos|vai|iria|sera|seria|devo|devera|preciso|pretendo|programad[oa]|a pagar|para pagar|pagar amanha|se pagar)\b/i;
const markers = ["paguei","pagamos","pagou","pago","paga","quitado","quitada","quitei","quitou","baixado","baixada","baixa","baixei","liquidado","liquidada","liquidei"];
const iso = d => d.toISOString().slice(0,10);
const shift = (d,n) => {const x=new Date(d+"T12:00:00Z");x.setUTCDate(x.getUTCDate()+n);return iso(x);};
function valid(d) {return !["1899-12-31","1900-01-01","1999-12-31"].includes(d) && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d+"T12:00:00Z")) && iso(new Date(d+"T12:00:00Z"))===d;}
function datesIn(s, year) {
  const out=[];
  for(const m of String(s||"").matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b|\b(\d{1,2})[\/.](\d{1,2})(?:[\/.](\d{4}))?\b/g)){
    const d=m[1]?m[1]+"-"+m[2]+"-"+m[3]:(m[6]||year)+"-"+m[5].padStart(2,"0")+"-"+m[4].padStart(2,"0");
    if(valid(d))out.push({date:d,index:m.index,end:m.index+m[0].length});
  }
  return out;
}
const stop = new Set("agora ok sempre bem pdf graficos grafico barras visualizacao visualizacoes visual planilha planilhas organizado organizada organizados organizadas organize organizar tabelas tabela colunas coluna formatado formatada formate formato padrao estilo modelo emoji emojis bonito bonita bonitinho bonitinha ordenado ordenada ordem cronologica cronologico agrupe agrupado agrupada subtotais subtotal gerais geral exiba mostrar incluir inclua confere separadas separados separado separada operacoes movimento movimentos comprovacao pagto tipo tipos meio meios forma formas inclusos inclusas pagamentos paga pagas pagou paguei pagamos pagamento pagamentos quitado quitada quitados quitadas incluindo pix boleto boletos cupom cupons cartao cartoes cheque cheques dinheiro transferencias completa completo completos completas detalhada detalhado detalhados detalhadas relação relações quais qual quanto quantos quantas que eu voce me mande manda enviar envie envia passe passa listar liste lista mostre mostrar veja ver confira conferir todos todas todo toda os as os pagamentos pagamento pagos pago paguei pagou pagamos boletos boleto contas conta fornecedores fornecedor baixas baixa baixados quitados foram fiz feito feitos ja em no na nos nas de do da dos das dia dias data datas hoje ontem anteontem semana mes meses periodo entre ate a o um uma e por para com desde ultimo ultimos ultimas ultimo ultimo recentes dinheiro financeiro atual abertas aberto aberto devem devo deve devendo divida dividas vencidas vencidos vencido pagar pagaram recebidos informei informado informados avisei avisados informe informacoes meus minhas meu minha comprovante comprovantes recibos recibo notas nota quitacoes quitacao quero preciso traga traz enviar envie despesas despesa gastos gasto custos custo sairam saiu saidas saida ele ela eles elas esta estavam estao sao sao ainda nessa nessa todos todos tudo fiz fizemos fizera feito feitos houve foram foi eram era sao realizados efetuados ainda tem tinha houve existe existem ha ja nessa nesse data datas periodo semana mes dias tambem total saldo quais quais quais data datas desse dessa deste desta nesse nessa neste nesta aos ao pelo pela pelos pelas sobre me diga diz diga sao sao identifique identificacao detalhe detalhes referentes referente realizados realizadas efetuados efetuadas feitos feitas quanto somam soma valor valores por favor favor faz faca fazer varredura dezembro novembro outubro setembro agosto julho junho maio abril marco fevereiro janeiro janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro".split(" "));
function termsFor(q) {
 const text=norm(q).replace(/\b(?:sempre\s+)?(?:tudo\s+)?(?:bem\s+)?(?:organizad[oa]s?|formatad[oa]s?|ordenad[oa]s?)\s+(?:em|por)\s+(?:tabelas?|data|ordem cronologica)\b/g," ");
 return [...new Set(text.replace(/\b\d{1,4}(?:[\/.-]\d{1,4})*\b/g," ").match(/[a-z]{3,}/g)||[])].filter(w=>!stop.has(w));
}
export function reportedPaymentDate(message,today) {
 const t=norm(message);
 if(/\bhoje\b/.test(t))return today;
 if(/\bontem\b/.test(t))return shift(today,-1);
 const year=today.slice(0,4);
 const bareDay=t.match(/^(?:eu )?(?:ja )?(?:paguei|quitei|pago|paga|pagou)\b.*?\bdia (\d{1,2})\s*[.!]?$/);
 if(bareDay && !/\b(?:vencimento|vence|vencid[oa])\b/.test(t)){
  const date=today.slice(0,7)+"-"+bareDay[1].padStart(2,"0");
  if(valid(date)&&date<=today)return date;
 }
 for(const d of datesIn(t,year)){
  const before=t.slice(Math.max(0,d.index-90),d.index);
  if(/\b(?:paguei|pagamos|pagou|pago|paga|quitei|quitado|quitada|baixado|baixa|liquidado)\b/.test(before)
     && /\b(?:em|dia|no dia)\s*$/.test(before) && !/\b(?:vencimento|vence|vencer|vencido|vencida)\b/.test(before))return d.date;
 }
 return "";
}
export function reportedPaymentIntent(message,today="") {
 const t=norm(message).trim();
 const date=today?reportedPaymentDate(t,today):"";
 if(date && date>today)return false;
 if(/[?]/.test(t) || /\b(?:nao|nunca|vou|irei|devo|amanha|sera|seria|se|talvez)\b/.test(t))return false;
 return /^(?:eu\s+)?(?:ja\s+)?(?:paguei|quitei|pago|paga|pagou|pafuei|apgou|(?:esta|estava|foi)\s+(?:pago|paga|quitado|quitada))\b/.test(t)
   || /\b(?:ja\s+)?(?:foi\s+)?(?:pago|paga|quitado|quitada|pagou)\s*[.!]?$/.test(t) && !/\bmercado pago\b/.test(t);
}
export function paymentHistoryIntent(message,today) {
 const t=norm(message);
 if(/\b(?:registre|lance|lancar|cadastrar|baixe|baixar|atualize|corrija|integrar|integre|quero pagar|vou pagar)\b/.test(t))return null;
 const question=/\b(?:varredura|todos os pagamentos)\b/.test(t) || /\?/.test(t) || /^(?:pagamentos|baixas)\s+(?:de|do|da|em|no|na|hoje|ontem|dia|todos)\b/.test(t) || /\b(?:quero|preciso|traga|quais|qual|quanto|quantos|quantas|liste|listar|lista|mostre|mostrar|mande|manda|envie|enviar|passe|passa|confira|conferir|o que|tudo que|varredura|historico|relatorio|relacao|verifique|tem|houve)\b/.test(t);
 const paidQuery=/\b(?:paguei|pagamos|pagou|pago|paga|pagos|pagas|pagamentos|pagamento|quitados|quitadas|baixas|baixados|baixadas|liquidados|liquidadas)\b/.test(t);
 const openQuery=/\b(?:em aberto|a pagar|devendo|dividas?|devo|deve|vencidas?|vencidos?)\b/.test(t);
 if(!question || (!paidQuery && !openQuery) || /\b(?:a receber|recebimentos|recebi)\b/.test(t))return null;
 let from="",to="";
 const explicit=datesIn(t,today.slice(0,4));
 if(explicit.length){from=explicit[0].date;to=explicit[1]?.date||from;}
 else if(/\banteontem\b/.test(t))from=to=shift(today,-2);
 else if(/\bontem\b/.test(t))from=to=shift(today,-1);
 else if(/\bhoje\b/.test(t))from=to=today;
 else {
   const days=t.match(/\b(?:ultimos|ultimas)\s+(\d{1,3})\s+dias\b/);
   const day=t.match(/\bdia\s+(\d{1,2})\b/);
   const months=["janeiro","fevereiro","marco","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
   const month=months.findIndex(m=>new RegExp("\\b"+m+"\\b").test(t));
   if(days && Number(days[1])>0){from=shift(today,1-Number(days[1]));to=today;}
   else if(day){from=to=today.slice(0,7)+"-"+day[1].padStart(2,"0");}
   else if(month>=0){const year=t.match(/\b20\d{2}\b/)?.[0]||today.slice(0,4);from=year+"-"+String(month+1).padStart(2,"0")+"-01";const d=new Date(from+"T12:00:00Z");d.setUTCMonth(d.getUTCMonth()+1);to=shift(iso(d),-1);}
   else if(/\besta semana\b|\nessa semana\b/.test(t)){const d=new Date(today+"T12:00:00Z");from=shift(today,-((d.getUTCDay()+1)%7));to=shift(from,6);}
   else if(/\bmes passado\b/.test(t)){to=shift(today.slice(0,7)+"-01",-1);from=to.slice(0,7)+"-01";}
   else if(/\b(?:este|esse) mes\b/.test(t)){from=today.slice(0,7)+"-01";to=today;}
 }
 if((from && (!valid(from)||!valid(to)||from>to)) || !valid(today))return null;
 return {mode:openQuery?"reconcile":"paid",from,to,terms:termsFor(t)};
}
function inRange(d,q){return !!d && (!q.from || (d>=q.from && d<=q.to));}
function localDay(v){
 if(!v)return "";
 const br=String(v).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
 if(br){const d=br[3]+"-"+br[2]+"-"+br[1];return valid(d)?d:"";}
 if(/^\d{4}-\d{2}-\d{2}$/.test(String(v)))return valid(String(v))?String(v):"";
 const d=new Date(v);if(Number.isNaN(d.valueOf()))return "";
 const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
 return valid(day)?day:"";
}
function matches(text,terms){const s=norm(text);return !terms.length || terms.some(t=>s.includes(t));}
function paymentDate(line,year) {
 const s=norm(line);
 for(const d of datesIn(line,year)){
   const before=s.slice(Math.max(0,d.index-90),d.index);
   if(/\b(?:paguei|pagamos|pagou|pag[oa]s?|quitei|quitad[oa]s?|baixad[oa]s?|baixa|liquidad[oa]s?)\b/.test(before)
      && /\b(?:em|dia|no dia)\s*$/.test(before) && !/\b(?:vencimento|vence|vencer|vencido|vencida)\b/.test(before))return d.date;
 }
 return "";
}
// Uma mensagem sem data de pagamento explícita é identificada pela data do aviso.
export function paymentMentions(row,source,q) {
 const body=String(row.conteudo||"");const reported=localDay(row.criado_em);
 const year=(q.from||reported||"2026").slice(0,4);
 const lines=body.split(/\r?\n/);const found=[];
 let headingDate="",headingPaid=false;
 for(let i=0;i<lines.length;i++){
   const line=lines[i].trim();if(!line)continue;
   const n=norm(line).replace(/\bmercado pago\b/g,"mercado");
   const dates=datesIn(line,year);
   if(dates.length && line.length<100 && !/\b(?:vencimento|vence|vencer|a pagar)\b/.test(n)
     && (/^(?:[^\p{L}\p{N}]*)(?:\d|pagamentos|pagos|baixas|pagos em|dia\b)/u.test(n))){
     headingDate=dates[0].date;headingPaid=/\b(?:pagamentos|pagos|baixas|pago|pagas)\b/.test(n); 
   } else if(/^#{1,6}\s|^(?:pagamentos|contas|provisoes|vencimentos|a pagar|em aberto)\b/.test(n) && !paid.test(n)) {headingPaid=false;headingDate="";}
   const positive=(paid.test(n) || /\bbaixa\s+(?:informada|efetuada|realizada|confirmada|registrada|concluida|em|dia)\b/.test(n)) && !future.test(n) && !/[?]/.test(line);
   const tableRow=headingPaid && !/[?]/.test(line) && !future.test(n) && /R\$\s*[\d.]+,\d{2}|\b\d+[.,]\d{2}\b/.test(line);
   if(!positive && !tableRow)continue;
   // "baixa" isolada pode ser uma instrução ou uma pendência.
   if(!/\b(?:paguei|pagamos|pagou|pago|paga|quitad[oa]|quitei|quitou|baixad[oa]|baixei|baixou|liquidad[oa]|liquidei)\b/.test(n)
      && !/\bbaixa\s+(?:informada|efetuada|realizada|confirmada|em|dia)\b/.test(n) && !tableRow)continue;
   if(!matches(line,q.terms))continue;
   const date=paymentDate(line,year)||(headingPaid?headingDate:"");
   const isUser=source==="arthur_mensagens" && (!row.papel || row.papel==="user");
   const relevantDate=date||(source==="arthur_mensagens"?reported:"");
   if(q.mode==="paid" && q.from && !inRange(relevantDate,q))continue;
   found.push({source,id:row.id,text:line,date,reported,kind:isUser?"relato":"documento",title:row.titulo||""});
 }
 return found;
}
async function readPages(db,table,columns,configure,visit,deadline,progress) {
 let offset=0, expected=null, cursor=null;const seen=new Set();
 const history=table==="arthur_mensagens";
 const pageSize=history?200:table.startsWith("arthur_")?50:500;
 try {
   while(Date.now()<deadline){
     let q=configure(db.from(table).select(columns,history?{}:{count:"exact"})).order("id",{ascending:!history});
     if(history&&cursor!==null)q=q.lt("id",cursor);
     q=history?q.range(0,pageSize-1):q.range(offset,offset+pageSize-1);
     if(typeof q.abortSignal==="function")q=q.abortSignal(AbortSignal.timeout(Math.max(1000,deadline-Date.now())));
     const {data,error,count}=await q;
     if(error)return {table,complete:false,read:offset,error:true};
     if(!history&&expected===null)expected=count;
     else if(!history&&count!==null && count!==expected)return {table,complete:false,read:offset,error:true};
     const rows=data||[];
     if(!rows.length)return {table,complete:expected===null||offset>=expected,read:offset};
     for(const row of rows){if(seen.has(row.id))return {table,complete:false,read:offset,error:true};seen.add(row.id);visit(row);}
     offset+=rows.length;
     if(history){
       cursor=rows.at(-1).id;
       if(rows.length<pageSize)return {table,complete:true,read:offset};
     }else if(offset>=expected && expected!==null)return {table,complete:true,read:offset};
     progress(table,offset);
   }
 } catch {}
 return {table,complete:false,read:offset,error:true};
}
export async function scanPaymentHistory(db,userId,q,onProgress=()=>{},budget=90000){
 if(!q)return null;
 const deadline=Date.now()+budget, rows=[], mentions=[], undated=[], pendingDocuments=[], openRows=[];
 const attachmentRequests=new Set(), assistantEvidence=[], pendingActions=[];
 let lastProgress=0;
 const progress=()=>{if(Date.now()-lastProgress>4000){lastProgress=Date.now();onProgress("Varrendo todos os bancos e históricos…");}};
 onProgress("Varrendo todos os bancos e históricos…");
 const paidFilter="status.ilike.%pago%,status.ilike.%paga%,status.ilike.%quitado%,status.ilike.%quitada%,status.ilike.%baixado%,status.ilike.%baixada%,status.ilike.%liquidado%,status.ilike.%liquidada%";
 const wordFilter=markers.map(w=>"conteudo.ilike.%"+w+"%").join(",");
 const visitFinance=(table,row)=>{
   const status=norm(row.status).trim();
   if(!/\b(?:pago|paga|quitado|quitada|baixado|baixada|liquidado|liquidada)\b/.test(status))return;
   if(/\b(?:nao|parcial|cancelado|cancelada)\b/.test(status)) {undated.push({...row,source:table,reason:"Situação exige conferência"});return;}
   if(table==="financeiro_lancamentos" && /receb|entrada|saldo_inicial/.test(norm(row.tipo)))return;
   const name=row.favorecido||row.fornecedor||row.descricao||"";
   if(!matches([name,row.descricao,row.documento,row.observacao].join(" "),q.terms))return;
   const date=localDay(row.data_movimento)||(table==="contas_pagar"?paymentDate(row.observacao||"",""):"");
   const item={...row,source:table,date,name};
   if(q.mode==="reconcile" || inRange(date,q))rows.push(item);
   else if(!date && (!q.from || inRange(localDay(row.vencimento),q)))undated.push(item);
 };
 const assumedDates=new Map();
 const jobs=[
  ...(q.mode==="reconcile"?["financeiro_lancamentos","contas_pagar"].map(table=>readPages(db,table,
    table==="financeiro_lancamentos"?"id,tipo,descricao,favorecido,documento,vencimento,valor,status,observacao,conta_bancaria":"id,fornecedor,documento,vencimento,valor,status,observacao,forma_pagamento",
    b=>b.or("status.ilike.%aberto%,status.ilike.%aberta%,status.ilike.%confirmado%,status.ilike.%pendente%,status.ilike.%vencido%,status.ilike.%atraso%"),r=>{
      const st=norm(r.status);
      if(/pago|paga|quitado|quitada|baixado|baixada|liquidado|liquidada|cancelad|recebido/.test(st))return;
      if(table==="financeiro_lancamentos" && !["conta_pagar","salario","retirada"].includes(r.tipo))return;
      if(!matches([r.favorecido,r.fornecedor,r.descricao,r.documento,r.observacao].join(" "),q.terms))return;
      const due=localDay(r.vencimento);
      if(q.from && due && (due>q.to || (q.from!==q.to && due<q.from)))return;
      openRows.push({...r,source:table});
    },deadline,progress)):[]),
  readPages(db,"financeiro_lancamentos","id,tipo,descricao,categoria,favorecido,documento,vencimento,competencia,data_movimento,valor,status,observacao,conta_bancaria,forma_pagamento,origem",b=>b.or(paidFilter),r=>visitFinance("financeiro_lancamentos",r),deadline,progress),
  readPages(db,"contas_pagar","id,fornecedor,documento,vencimento,valor,status,observacao",b=>b.or(paidFilter),r=>visitFinance("contas_pagar",r),deadline,progress),
  readPages(db,"arthur_mensagens","id,conteudo,criado_em,papel,anexo,request_id",b=>b.eq("usuario_id",userId),r=>{
    const body=norm(r.conteudo);
    if(!r.anexo && !markers.some(marker=>body.includes(marker)))return;
    const found=paymentMentions(r,"arthur_mensagens",q);
    if(r.papel==="user")mentions.push(...found.map(entry=>{
    const detail=noticeDetails(entry.text,null);
    const subject=norm(detail?.favorecido);
    const confirmation=!!subject&&!/^(?:em dia|com atraso|na data|via |pela? |pelo |ontem\b|hoje\b|cress?ol(?: pj| pf)?$)/.test(subject) &&
      !/\b(?:teste homologacao arthur|dias? de atraso|indique|use o status|exemplo ficticio)\b/.test(norm(entry.text));
    return {...entry,requestId:r.request_id,confirmation};
  }));
    else if(r.request_id && found.length)assistantEvidence.push({requestId:r.request_id,found});
    const files=(Array.isArray(r.anexo)?r.anexo:r.anexo?[r.anexo]:[]).filter(a=>a?.filename || a?.nome);
    const reported=localDay(r.criado_em);
    if(r.papel==="user" && files.length && r.request_id)attachmentRequests.add(r.request_id);
    if(r.papel==="user" && files.length && inRange(reported,q))
      for(const f of files) {
        const name=f.filename||f.nome||"";
        if (/comprovante|pix|boleto|pagamento|financeiro|fatura|guia|cupom|nf.?e/i.test(name) ||
            /\b(?:paguei|pago|paga|pagamos|pagou|quitei|quitado|baixa|pagamento)\b/.test(norm(r.conteudo)))
          pendingDocuments.push({name,reported,requestId:r.request_id,storagePath:f.storagePath,storageBucket:f.storageBucket,mimeType:f.mimeType});
      }
   },deadline,progress),
  readPages(db,"arthur_acoes_pendentes","id,acao,status,dados,resultado,criado_em",
   b=>b.eq("usuario_id",userId).in("status",["confirmada","pendente"]).in("acao",["baixar_financeiro","criar_financeiro"]),r=>{
    if(r.status==="pendente")pendingActions.push({...r,reported:localDay(r.criado_em)});
    else if(r.acao==="baixar_financeiro" && r.dados?.data_assumida && r.resultado?.id)
      assumedDates.set(String(r.resultado.id),r.dados.data);
   },deadline,progress),
  readPages(db,"retiradas","id,data,valor,favorecido,observacao,autorizada_por_rodrigo",b=>b,r=>{
    const date=localDay(r.data);
    if(matches([r.favorecido,r.observacao].join(" "),q.terms) && (q.mode==="reconcile" || inRange(date,q)))
      rows.push({...r,source:"retiradas",date,name:r.favorecido,status:"retirada registrada"});
   },deadline,progress),
  readPages(db,"arthur_base_conhecimento","id,titulo,conteudo,criado_em",b=>b.eq("empresa_id","MEGA_SUL").eq("ativo",true).or(wordFilter),r=>{
    const parsed=paymentReportEntries(r,q);
    mentions.push(...(parsed===null?paymentMentions(r,"arthur_base_conhecimento",q):parsed));
  },deadline,progress)
 ];
 const [coverage,confirmed]=await Promise.all([
   Promise.all(jobs),
   typeof db.rpc==="function"?findConfirmedPaymentMemory(db,userId,q):Promise.resolve({rows:[],coverage:null})
 ]);
 if(confirmed.coverage)coverage.push(confirmed.coverage);
 const linked=new Set(confirmed.rows.filter(r=>!r.parcial&&r.financeiro_id!=null).map(r=>String(r.financeiro_id)));
 for(const entry of assistantEvidence)if(attachmentRequests.has(entry.requestId)){
   mentions.push(...entry.found);
 }
 for(const r of rows)if(r.source==="financeiro_lancamentos" && assumedDates.has(String(r.id)))r.dateAssumed=true;
 const paidRows=mergeConfirmedPayments(rows,confirmed.rows);
 const pendingConfirmations=unconfirmedPaymentActions(pendingActions,[...paidRows,...confirmed.rows],q);
 return {query:q,rows:paidRows,mentions,undated,pendingDocuments,pendingConfirmations,
  confirmedMemory:confirmed.rows,openRows:openRows.filter(r=>r.source!=="financeiro_lancamentos"||!linked.has(String(r.id))),
  coverage,complete:coverage.every(x=>x.complete)};
}
const br = d => d ? d.split("-").reverse().join("/") : "";
// Só concilia relatos explícitos do próprio usuário com um único título
// compatível. Nenhum pagamento bancário é executado.
export async function reconcileReportedPayments(db,userId,result,stableId,today,onProgress=()=>{},budget=25000) {
 if(!result)return {saved:0,pending:0};
 const reports=result.mentions.filter(m=>m.kind==="relato" && reportedPaymentIntent(m.text,today));
 if(!reports.length)return {saved:0,pending:0};
 const deadline=Date.now()+budget, candidates=[];
 const coverage=await readPages(db,"financeiro_lancamentos",
  "id,tipo,descricao,favorecido,documento,valor,status,atualizado_em,conta_bancaria,data_movimento,vencimento",
  b=>b.in("status",["aberto","confirmado","pago","recebido"]),r=>{
    if(["conta_pagar","salario","retirada"].includes(r.tipo))candidates.push(r);
  },deadline,()=>onProgress("Varrendo os títulos para conciliar pagamentos…"));
 if(!coverage.complete)return {saved:0,pending:reports.length};
 const clean=v=>norm(v).replace(/[^a-z0-9]+/g," ").trim();
 let saved=0,pending=0;
 for(const report of reports){
  if(Date.now()>deadline){pending++;continue;}
  const text=clean(report.text);
  const amount=report.text.match(/R\$\s*([\d.]+(?:,\d{2})?)/i);
  const value=amount?Number(amount[1].replace(/\./g,"").replace(",",".")):null;
  const doc=report.text.match(/\b(?:nf|boleto|documento|fatura)\s*[:#º-]?\s*(\d{3,})\b/i)?.[1];
  if(value===null && !doc){pending++;continue;}
  const possible=candidates.filter(r=>{
   const names=[r.favorecido,r.descricao].map(clean).filter(n=>n.length>=5);
   const nameMatch=names.some(n=>(n.includes(" ") || value!==null || !!doc) && (" "+text+" ").includes(" "+n+" "));
   return nameMatch && (value===null || Math.round(Number(r.valor)*100)===Math.round(value*100)) && (!doc || clean(r.documento).includes(doc));
  });
  if(possible.length!==1){pending++;continue;}
  const row=possible[0];
  if(row.status==="pago")continue;
  if(!["aberto","confirmado"].includes(row.status)){pending++;continue;}
  const date=report.date||report.reported;
  if(!date || date>today){pending++;continue;}
  const bank=report.text.match(/\b(nubank|cressol(?:\s+(?:pj|pf))?|cresol(?:\s+(?:pj|pf))?|infinity|caixa|mercado pago|dinheiro|cheque)\b/i)?.[1]||"Não informado";
  const id=stableId(userId+":relato:"+report.id+":"+row.id);
  const {error}=await db.from("arthur_acoes_pendentes").insert({id,usuario_id:userId,request_id:"relato:"+report.id,
   acao:"baixar_financeiro",dados:{registro_id:String(row.id),descricao:row.descricao,valor:Number(row.valor),
    data:date,banco:bank,versao:row.atualizado_em,data_assumida:!report.date,fonte:"Relato do usuário "+report.id},
   resumo:"Baixa por pagamento informado · "+row.descricao});
  if(error && error.code!=="23505"){pending++;continue;}
  const {data:decision,error:decisionError}=await db.rpc("arthur_decidir_acao",{p_id:id,p_confirmar:true});
  if(decisionError || decision?.status!=="confirmada"){pending++;continue;}
  row.status="pago";row.data_movimento=date;saved++;
  if(result.openRows)result.openRows=result.openRows.filter(r=>!(r.source==="financeiro_lancamentos" && String(r.id)===String(row.id)));
  const item={...row,source:"financeiro_lancamentos",name:row.favorecido||row.descricao,date,dateAssumed:!report.date,conta_bancaria:bank};
  result.rows=result.rows.filter(r=>!(r.source==="financeiro_lancamentos"&&String(r.id)===String(row.id)));
  if(result.query.mode==="reconcile" || inRange(date,result.query))result.rows.push(item);
 }
 return {saved,pending};
}
// Uma fotografia antiga pode continuar aberta depois da baixa no financeiro.
export function resolvePaymentConflicts(result){
 if(!result)return;
 const paid=(result.rows||[]).filter(r=>r.source==="financeiro_lancamentos" && r.status==="pago" || r.source==="arthur_memoria_pagamentos" && !r.parcial);
 const clean=v=>norm(v).replace(/[^a-z0-9]+/g," ").trim();
 const day=v=>localDay(v);
 const conflicts=[];
 result.openRows=(result.openRows||[]).filter(r=>{
  if(r.source!=="contas_pagar" || !r.documento)return true;
  const name=clean(r.fornecedor),doc=clean(r.documento),due=day(r.vencimento);
  if(!name || !doc)return true;
  const matches=paid.filter(p=>clean(p.documento)===doc && (!due || !day(p.vencimento) || day(p.vencimento)===due) &&
    [p.favorecido,p.name].some(n=>clean(n)===name) && Math.round(Number(p.valor)*100)===Math.round(Number(r.valor)*100));
  if(matches.length!==1)return true;
  conflicts.push({cadastro:r,baixa:matches[0]});return false;
 });
 result.legacyConflicts=[...(result.legacyConflicts||[]),...conflicts];
}
export function categoricalNoDebt(answer){
 return /\b(?:nao (?:deve|devemos|ha dividas?|ha contas?|tem dividas?|tem contas?|existe divida|existem dividas)|sem (?:dividas?|pendencias?)|nenhuma (?:divida|conta|pendencia))\b/.test(norm(answer));
}
export function formatOpenPaymentEvidence(result){
 const rows=result?.openRows||[];
 const out=["**Títulos em aberto no cadastro consultado**"];
 for(const r of rows){
  const value=Number(r.valor);
  out.push("• "+[r.favorecido||r.fornecedor||r.descricao,r.documento&&"Doc. "+r.documento,
   Number.isFinite(value)?value.toLocaleString("pt-BR",{style:"currency",currency:"BRL"}):"",
   r.vencimento&&"Venc. "+(localDay(r.vencimento)?localDay(r.vencimento).split("-").reverse().join("/"):"não identificado"),
   r.status,r.source==="contas_pagar"?"Contas a pagar":"Financeiro"].filter(Boolean).join(" · "));
 }
 out.push("O status atual do cadastro pode divergir de um aviso de pagamento. Confira o vínculo dos títulos antes de pagar novamente.");
 if(!result.complete)out.push("⚠️ A varredura ficou parcial.");
 return out.join("\n\n").replace(/\n\n• /g,"\n• ");
}
export function paymentReconciliationEvidence(result, maxChars=80000) {
 if(!result)return "";
 const q=result.query;
 const relevantDate=d=>!q.from || !d || d>=q.from;
 const relevantRows=result.rows.filter(r=>!q.from || (localDay(r.vencimento)>=q.from && localDay(r.vencimento)<=q.to) || relevantDate(r.date));
 const relevantMentions=result.mentions.filter(r=>relevantDate(r.date||r.reported));
 const all=[...relevantRows.map(r=>({tipo:"baixa",...r})),...(result.legacyConflicts||[]).map(r=>({tipo:"divergência de cadastro conciliada por documento",...r})),...(result.openRows||[]).map(r=>({tipo:"em aberto no cadastro",...r})),...relevantMentions.map(r=>({tipo:r.kind,...r})),...result.undated.map(r=>({tipo:"data incerta",...r})),...(result.pendingConfirmations||[]).map(r=>({tipo:"aguarda confirmação pelo texto azul",registro:pendingPaymentLabel(r)}))];
 let used=0,lines=[];
 for(const row of all){const line=JSON.stringify(row);if(used+line.length>maxChars)break;lines.push(line);used+=line.length+1;}
 return JSON.stringify({coberturaCompleta:result.complete, fontes:result.coverage, itensSelecionados:lines.length,
  itensEncontrados:all.length, selecaoParcial:lines.length<all.length})+"\n"+lines.join("\n");
}
export function formatPaymentHistory(result) {
 const {query:q,rows,mentions,undated,pendingConfirmations=[],complete}=result;
 const range=q.from?(q.from===q.to?br(q.from):br(q.from)+" a "+br(q.to)):"todo o histórico";
 const out=["**Pagamentos · "+range+"**"];
 const unique=new Map();
 for(const r of rows){const key=r.documento && r.date ? [norm(r.documento),norm(r.name),Number(r.valor),r.date,norm(r.status)].join("|") : r.source+"|"+r.id;
   const old=unique.get(key);if(old && !old.sources.includes(r.source))old.sources.push(r.source);else unique.set(key+"|"+(old?r.source+"|"+r.id:""),{...r,sources:[r.source]});}
 if(unique.size){
  out.push("**Baixas registradas**");
  for(const r of [...unique.values()].sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.name).localeCompare(String(b.name)))){
   const value=Number(r.valor);out.push("• "+[r.name,r.documento&&"Doc. "+r.documento,Number.isFinite(value)?value.toLocaleString("pt-BR",{style:"currency",currency:"BRL"}):"",r.date&&(r.dateAssumed?"Aviso em "+br(r.date):br(r.date)),r.conta_bancaria,r.status].filter(Boolean).join(" · "));
  }
 }
 const seen=new Set(),reported=[],docs=[];
 for(const m of mentions){
  const key=norm(m.text).replace(/\s+/g," ");
  if(seen.has(key))continue;seen.add(key);
  // Mantém relatos que podem corresponder a uma baixa como referência, sem somar novamente.
  const line=m.text+" · "+(m.date?(m.dateKind==="referencia"?"Data de referência ":"Pagamento em ")+br(m.date):m.kind==="relato"?"Informado em "+(br(m.reported)||"data não informada"):"Data de pagamento não identificada");
  (m.kind==="relato"?reported:docs).push("• "+line+(m.title?" · "+m.title:""));
 }
 if(reported.length)out.push("**Informados nas conversas**",...reported);
 if(docs.length)out.push("**Pagamentos identificados nos relatórios e documentos**","As referências documentais podem coincidir com baixas cadastradas. Não some os dois grupos sem conciliar.",...docs);
 if(pendingConfirmations.length)out.push("**Aguardando confirmação pelo texto azul**",
  "Abra a mensagem original para confirmar.",...pendingConfirmations.map(action=>"• "+pendingPaymentLabel(action)));
 if(undated.length){out.push("**Baixas sem data confirmada**");for(const r of undated)out.push("• "+[r.favorecido||r.fornecedor||r.descricao,r.documento,r.valor!=null?Number(r.valor).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}):"",r.reason].filter(Boolean).join(" · "));}
 if(!unique.size&&!reported.length&&!docs.length&&!undated.length&&!pendingConfirmations.length)
  out.push(complete?"Não localizei baixas ou relatos explícitos nesse período nas fontes consultadas.":"Não foi possível concluir a busca de pagamentos neste período.");
 if(!complete)out.push("⚠️ A varredura ficou parcial. Fontes não concluídas · "+result.coverage.filter(x=>!x.complete).map(x=>x.table).join(", ")+". A ausência de outros pagamentos ainda não foi confirmada.");
 return out.join("\n\n").replace(/\n\n• /g,"\n• ");
}

