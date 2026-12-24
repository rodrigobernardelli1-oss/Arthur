// Apresentação de respostas financeiras sem repetir avisos genéricos.
function splitOutsideParentheses(text) {
  const parts = [];
  let depth = 0, start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") depth = Math.max(0, depth - 1);
    else if (text[i] === "·" && depth === 0) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts;
}

export function formatGroupedFinancialLine(line) {
  const clean = line.trim().replace(/^[-*•]\s*/, "");
  if (!/^\d{2}\/\d{2}(?:\/\d{4})?\s*·\s*ateli[eê]s\s*·/i.test(clean)) return null;
  const parts = splitOutsideParentheses(clean);
  if (parts.length < 4) return null;
  const [date, group, ...entries] = parts;
  let total = "";
  if (/^(?:r\$\s*)?[\d.]+,\d{2}$/i.test(entries.at(-1))) total = entries.pop();
  const rows = [];
  for (const entry of entries) {
    const match = entry.match(/^(.+?)\s+(?:R\$\s*)?([\d.]+,\d{2})(?:\s*\((.*)\))?$/i);
    if (!match) return null;
    const escape = s => s.replace(/\|/g, "\\|");
    rows.push(`| ${escape(match[1])} | R$ ${match[2]} | ${escape(match[3] || "—")} |`);
  }
  if (!rows.length) return null;
  return [`**${group} · ${date}**`, "", "| Ateliê | Valor informado | Baixas e observações |",
    "| --- | ---: | --- |", ...rows, ...(total ? ["", `**Total da referência** · R$ ${total.replace(/^R\$\s*/i, "")}`] : [])].join("\n");
}

const dayNames=["dom","seg","ter","qua","qui","sex","sáb"];
function osRow(line){
 if(/^\s*\|/.test(line)||!line.includes("|"))return null;
 const parts=line.trim().replace(/^[-*•]\s*/,"").split("|").map(v=>v.trim());
 const os=parts.findIndex(v=>/^\d{5,8}$/.test(v));
 const date=parts.findIndex(v=>/^\d{2}\/\d{2}\/\d{4}(?:\s|$)/.test(v));
 const value=parts.findIndex(v=>/^R\$\s*[\d.]+,\d{2}$/.test(v));
 if(os<0||date<0||value<0||parts.length<4)return null;
 const m=parts[date].match(/^(\d{2})\/(\d{2})\/(\d{4})/);
 const d=new Date(Date.UTC(+m[3],+m[2]-1,+m[1]));
 if(d.getUTCDate()!==+m[1]||d.getUTCMonth()!==+m[2]-1)return null;
 const rest=parts.filter((_,i)=>![os,date,value].includes(i));
 if(!rest.length)return null;
 const qty=rest.findIndex(v=>/^\d[\d.]*\s*(?:un\.?|unidades)?$/i.test(v));
 const quantity=qty>=0?rest.splice(qty,1)[0]:"—";
 const client=rest.shift()||"—",product=rest.shift()||"—",stage=rest.join(" · ")||"—";
 const week=new Date(d);week.setUTCDate(d.getUTCDate()-(d.getUTCDay()+1)%7);
 const esc=v=>String(v).replace(/\|/g,"\\|");
 return {date:d.getTime(),week:week.getTime(),row:[m[0]+" · "+dayNames[d.getUTCDay()]+".",parts[os],client,product,quantity,parts[value],stage].map(esc)};
}
function osBlocks(lines){
 const out=[];
 for(let i=0;i<lines.length;){
  const first=osRow(lines[i]);
  if(!first){out.push(lines[i++]);continue;}
  const rows=[first];let j=i+1;
  while(j<lines.length){const r=osRow(lines[j]);if(!r)break;rows.push(r);j++;}
  if(rows.length<2){out.push(lines[i++]);continue;}
  const groups=new Map();
  for(const r of rows.sort((a,b)=>a.date-b.date)){if(!groups.has(r.week))groups.set(r.week,[]);groups.get(r.week).push(r.row);}
  for(const [week,group] of groups){
   const a=new Date(week),b=new Date(week+6*86400000);
   const fmt=d=>String(d.getUTCDate()).padStart(2,"0")+"/"+String(d.getUTCMonth()+1).padStart(2,"0")+"/"+d.getUTCFullYear();
   out.push("","**🟡 Semana de "+fmt(a)+" (sáb) a "+fmt(b)+" (sex)**","","| Entrega prevista | OS | Cliente | Produto | Qtd. | Valor | Etapa |","| --- | --- | --- | --- | ---: | ---: | --- |",...group.map(r=>"| "+r.join(" | ")+" |"),"");
  }
  i=j;
 }
 return out;
}

// Converte apenas tabelas delimitadas com cabeçalhos reconhecidos.
// Linhas livres e trechos de documentos sem cabeçalho permanecem intactos.
function delimitedCells(line, separator) {
  const cells=[]; let value="",quoted=false;
  for(let i=0;i<line.length;i++){
    const c=line[i];
    if(c==='"'){
      if(quoted && line[i+1]==='"'){value+='"';i++;}
      else quoted=!quoted;
    } else if(c===separator && !quoted){cells.push(value.trim());value="";}
    else value+=c;
  }
  if(quoted)return null;
  cells.push(value.trim());return cells;
}
function financialDelimitedBlocks(lines) {
  const out=[];
  const norm=s=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
  const labels={nome:"Nome",fornecedor:"Fornecedor",favorecido:"Favorecido",funcionario:"Funcionário",
    atelie:"Ateliê",descricao:"Descrição",vencimento:"Vencimento",pagamento:"Pagamento",
    data_pagamento:"Pagamento",data_movimento:"Movimento",valor:"Valor",status:"Status",situacao:"Status",
    documento:"Documento",parcela:"Parcela",observacoes:"Observações",observacao:"Observações"};
  const key=s=>norm(s).replace(/[\s-]+/g,"_");
  const esc=s=>String(s).replace(/\|/g,"\\|").replace(/\r?\n/g," ");
  for(let i=0;i<lines.length;){
    const line=lines[i], sep=line.includes(";")?";":null;
    const header=sep&&delimitedCells(line,sep);
    const keys=header?.map(key)||[];
    const name=keys.findIndex(k=>["nome","fornecedor","favorecido","funcionario","atelie","descricao"].includes(k));
    const amount=keys.indexOf("valor");
    const date=keys.findIndex(k=>["vencimento","pagamento","data_pagamento","data_movimento"].includes(k));
    if(name<0 || amount<0 || date<0){out.push(line);i++;continue;}
    const kept=keys.map((k,n)=>["id","registro_id","request_id","instrucoes","system_prompt"].includes(k)?-1:n).filter(n=>n>=0);
    const rows=[];let j=i+1;
    for(;j<lines.length;j++){
      if(!lines[j].includes(sep))break;
      const row=delimitedCells(lines[j],sep);
      if(!row || row.length!==keys.length || !row[name] || !/\d/.test(row[amount]))break;
      rows.push(row);
    }
    if(!rows.length){out.push(line);i++;continue;}
    if(out.length && out.at(-1)!=="")out.push("");
    out.push("| "+kept.map(n=>esc(labels[keys[n]]||header[n])).join(" | ")+" |",
      "| "+kept.map(n=>n===amount?"---:":"---").join(" | ")+" |",
      ...rows.map(row=>"| "+kept.map(n=>esc(row[n]||"—")).join(" | ")+" |"),"");
    i=j;
  }
  return out;
}

export function formatAnswerPresentation(answer) {
  const lines = osBlocks(financialDelimitedBlocks(String(answer || "").replace(/\r\n/g, "\n").split("\n")));
  const result = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^Esses dados são históricos quando não há confirmação mais recente\.?$/i.test(trimmed)) continue;
    // Preserva tabelas e separa seções de texto em qualquer módulo.
    const grouped = formatGroupedFinancialLine(line);
    if (grouped) { result.push(grouped); continue; }
    // Separa itens colados pelo modelo sem alterar linhas de tabelas.
    const parts = /^\s*\|/.test(line) ? [line] : line.replace(/\s+•\s+/g, "\n• ").split("\n");
    for (let part of parts) {
      part = part.replace(/^(\s*)[*•·]\s+/, "$1- ");
      const label = /^\s*(?:\*\*[^*]+\*\*|#{1,6}\s+.+)\s*$/.test(part);
      if (label && result.length && result.at(-1) !== "") result.push("");
      result.push(part);
      if (label) result.push("");
    }
  }
  // Listas de valores em linhas consecutivas ficam legíveis mesmo sem marcadores.
  const item = s => /^\s*[^|#*\-•][^\n]{1,100}\s(?:—|·|–)\s*(?:[^\n]*?)R\$\s*[\d.]+,\d{2}/i.test(s);
  const itemFlags = result.map(item);
  for (let i = 0; i < result.length; i++) {
    if (!itemFlags[i]) continue;
    if ((i > 0 && itemFlags[i - 1]) || (i + 1 < result.length && itemFlags[i + 1])) result[i] = "- " + result[i].trim();
  }
  return result.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const MONEY = /R\$\s*([\d.]+,\d{2})/g;
const cents = value => Number(value.replace(/\./g, "").replace(",", ""));
const money = value => "R$ " + (value / 100).toLocaleString("pt-BR", {minimumFractionDigits:2, maximumFractionDigits:2});
const cells = line => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(s=>s.trim());
const amounts = cell => [...cell.matchAll(MONEY)].map(m=>({text:m[0],value:cents(m[1])}));

// Confere somas declaradas em tabelas quando cada linha contém um valor monetário inequívoco.
export function reconcileFinancialTables(answer) {
  const lines = String(answer || "").split("\n");
  const replacements = new Map();
  for (let i=0; i<lines.length; i++) {
    if (!/^\s*\|/.test(lines[i])) continue;
    let end=i;
    while (end<lines.length && /^\s*\|/.test(lines[end])) end++;
    const block=lines.slice(i,end);
    const totalIndex=block.findIndex(line=>/^(?:\*\*|__)?total\b/i.test(cells(line)[0]||""));
    if (totalIndex<4) { i=end-1; continue; }
    const rows=block.slice(2,totalIndex).map(cells);
    const totalCells=cells(block[totalIndex]);
    const changes=[];
    for (let col=1; col<totalCells.length; col++) {
      const original=amounts(totalCells[col]);
      const values=rows.map(row=>amounts(row[col]||""));
      if (original.length!==1 || values.some(v=>v.length!==1)) continue;
      const sum=values.reduce((n,v)=>n+v[0].value,0);
      if (!Number.isSafeInteger(sum) || sum===original[0].value) continue;
      const old=original[0].text, next=money(sum);
      totalCells[col]=totalCells[col].replace(old,next);
      changes.push([old,next]);
    }
    if (changes.length) {
      lines[i+totalIndex]="| "+totalCells.join(" | ")+" |";
      for (const [old,next] of changes) {
        if (!replacements.has(old)) replacements.set(old,new Set());
        replacements.get(old).add(next);
      }
    }
    i=end-1;
  }
  // Atualiza menções do mesmo total fora das tabelas, se a correção for única.
  for (let i=0; i<lines.length; i++) {
    if (/^\s*\|/.test(lines[i])) continue;
    for (const [old,values] of replacements) {
      if (values.size===1) lines[i]=lines[i].split(old).join([...values][0]);
    }
  }
  return lines.join("\n");
}
