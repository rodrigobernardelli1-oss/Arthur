// Extrai linhas de relatórios com colunas de situação, descrição e valor.
// A data de referência permanece distinta da data efetiva do pagamento.
const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
export function paymentReportEntries(row,query) {
 const title=String(row.titulo||"");
 if(/megasul.fechamento.(?:outubro|novembro)/.test(norm(title)))return closingEntries(row,query);
 if(!/pagamentos|contas.a.pagar/i.test(norm(title)))return null;
 const lines=String(row.conteudo||"").split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 const entries=[];let groupDate="",record=null,stopped=false,recognized=false;
 const year=String(row.arquivo_nome||title).match(/20\d{2}/)?.[0]||(query.from||String(row.criado_em||"2026")).slice(0,4);
 function dateOf(s){
  const m=s.match(/\b(\d{2})\/(\d{2})(?:\/(\d{4}))?\b/);
  if(!m)return "";
  const d=(m[3]||year)+"-"+m[2]+"-"+m[1];
  return !Number.isNaN(Date.parse(d+"T12:00:00Z")) && new Date(d+"T12:00:00Z").toISOString().slice(0,10)===d?d:"";
 }
 function finish(){
  if(!record)return;
  const block=record.lines.join(" · "), normalized=norm(block);
  const explicit=block.match(/\bpago\s+(?:em|dia)\s+(\d{2}\/\d{2}(?:\/\d{4})?)/i);
  const date=explicit?dateOf(explicit[1]):record.date;
  if(record.amount && date && (/\bpago\b/.test(normalized)||/^ref\.\*/i.test(record.lines[0])&&/\bpix informado\b/i.test(block))
    && !/\b(?:nao pago|a pagar|cancelado|estornado)\b/.test(normalized)
    && (!query.from || date>=query.from&&date<=query.to)
    && (!(query.terms||[]).length || query.terms.some(t=>normalized.includes(norm(t))))) {
    const label=record.lines[0].replace(/^(?:Ref\.\*?|Pago)\s*/i,"")
      .replace(/\s{2,}R\$\s*[\d.]+,\d{2}\s*$/,"").trim();
    entries.push({source:"arthur_base_conhecimento",id:row.id+":"+record.index,
      text:label+" · R$ "+record.amount, name:label, amount:record.amount, date,dateKind:explicit?"pagamento":"referencia",reported:"",kind:"documento",title});
  }
  record=null;
 }
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  if(/^(?:pagamentos e comprovantes a conciliar|retiradas registradas|fontes e notas da confer[eê]ncia)/i.test(line)){finish();stopped=true;}
  if(stopped)continue;
  if(/^\d{2}\/\d{2}(?:\/\d{4})?(?:\s+(?:seg|ter|qua|qui|sex|s[aá]b|dom)\.?\b|\s*$)/i.test(line)){
   finish();const d=dateOf(line);if(d)groupDate=d;
  }
  if(/^Ref\.\*?\s|^Pago\s+(?!(?:em|via|dinheiro|por|com|no|na|pelo|pela|confirmado|informado|baixa|considerada|data)\b)[\p{L}0-9]/iu.test(line)){
   finish();recognized=true;
   const inline=line.match(/\s{2,}R\$\s*([\d.]+,\d{2})\s*$/);
   record={index:i,date:groupDate,amount:inline?.[1]||"",lines:[line]};
   continue;
  }
  if(record){
   const amount=line.match(/^R\$\s*([\d.]+,\d{2})\s*$/);
   if(amount){record.amount=amount[1];continue;}
   if(!/^(?:MEGA SUL \/ FINANCEIRO|AGENTE ARTHUR \/ CONTROLE FINANCEIRO|Data\s+Favorecido)/i.test(line))record.lines.push(line);
  }
 }
 finish();
 return recognized?entries:null;
}

// Os fechamentos aprovados de outubro e novembro usam a data de baixa
// na primeira coluna e terminam cada linha paga com o valor em reais.
function closingEntries(row,query){
 const year=(row.arquivo_nome||row.titulo).match(/20\d{2}/)?.[0];
 if(!year)return [];
 const entries=[];
 let active=false, record=null;
 for(const [index,raw] of String(row.conteudo||"").split(/\r?\n/).entries()){
  const line=raw.trim();
  const text=norm(line);
  if(/^(?:pagamentos de (?:outubro|novembro)|baixas posteriores de outubro)$/.test(text)){
   active=true;record=null;continue;
  }
  if(/^(?:pagos com (?:dia|data efetiva) a confirmar|em aberto para pagamento|pendencias na revisao|retiradas pessoais)\b/.test(text)){
   active=false;record=null;continue;
  }
  if(!active||!line)continue;
  const dated=line.match(/^(\d{2})\/(\d{2})(?:\/(20\d{2}))?\s*·\s*(?:(?:seg|ter|qua|qui|sex|s[aá]b|dom)\.?\s*)?(.*)$/i);
  if(dated){
   const date=(dated[3]||year)+"-"+dated[2]+"-"+dated[1];
   record={date,index,lines:[dated[4].trim()].filter(Boolean)};
   continue;
  }
  if(!record)continue;
  const amount=line.match(/^R\$\s*([\d.]+,\d{2})$/);
  if(!amount){record.lines.push(line);continue;}
  const name=record.lines.slice(0,3).join(" ").replace(/^(?:(?:seg|ter|qua|qui|sex|s[aá]b|dom)\.?\s+)?(?:\d{2}\/\d{2}(?:\/\d{4})?(?:\s*·\s*)?)?(?:(?:[àa] vista|a conferir|vari[aá]vel|fixa)\s+)*/i,"")
   .split(/\s+(?:Pago|Em aberto)\b/i)[0].trim();
  const evidence=norm(record.lines.join(" "));
  const paid=record.lines.some(value=>/^pag[oa]s?\b/i.test(norm(value)));
  const inRange=!query.from||record.date>=query.from&&record.date<=query.to;
  if(name&&paid&&inRange&&(!query.terms?.length||query.terms.some(t=>evidence.includes(norm(t))))){
   entries.push({source:"arthur_base_conhecimento",id:row.id+":"+record.index,text:name+" · R$ "+amount[1],
    name,amount:amount[1],date:record.date,dateKind:/data (?:efetiva|da baixa) a conferir|referencia/.test(evidence)?"referencia":"pagamento",
    kind:"documento",title:row.titulo});
  }
  record=null;
 }
 return entries;
}
