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
  return String(answer || "").split("\n").map(line => {
    const trimmed = line.trim();
    if (/^Esses dados são históricos quando não há confirmação mais recente\.?$/i.test(trimmed)) return null;
    const grouped = formatGroupedFinancialLine(line);
    return grouped || line.replace(/^(\s*)\*\s+/, "$1• ");
  }).filter(line => line !== null).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
