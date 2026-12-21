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

export function formatAnswerPresentation(answer) {
  const lines = String(answer || "").replace(/\r\n/g, "\n").split("\n");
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
