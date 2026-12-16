function parseLine(line) {
  const out = []; let field = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (c === ";" && !quoted) { out.push(field.trim()); field = ""; }
    else field += c;
  }
  if (quoted) throw new Error("Campo CSV com aspas incompletas.");
  out.push(field.trim()); return out;
}
function isoDate(s) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s || "");
  if (!m) throw new Error("Data inválida: " + s);
  const iso = m[3] + "-" + m[2] + "-" + m[1];
  const d = new Date(iso + "T12:00:00Z");
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) throw new Error("Data inválida: " + s);
  return iso;
}
export function parseReceivables(text, name) {
  const stamp = /\((\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\)\.csv$/i.exec(name);
  if (!stamp) throw new Error("O nome precisa conter a data e hora da exportação, como (20261216-112946).csv.");
  const base = stamp[3] + "/" + stamp[2] + "/" + stamp[1];
  isoDate(base);
  const snapshot = base + " " + stamp[4] + ":" + stamp[5] + ":" + stamp[6];
  const rows = []; let due = "";
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (!/documento/i.test(lines[0]) || !/cliente/i.test(lines[0])) throw new Error("Cabeçalho de contas a receber não reconhecido.");
  for (const line of lines.slice(1)) {
    if (!line.trim()) continue;
    const match = /^Vencimento:\s*(\d{2}\/\d{2}\/\d{4})\s*$/i.exec(line.trim());
    if (match) { due = match[1]; isoDate(due); continue; }
    const [documento, emissao, cliente, valor, atraso, conta, ...extra] = parseLine(line);
    if (!due || !documento || !cliente || valor === undefined || conta === undefined || extra.length) throw new Error("Linha incompleta no arquivo.");
    const normalized = valor.replace(/^R\$\s*/, "").replace(/\./g, "").replace(",", ".");
    if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) throw new Error("Valor inválido: " + valor);
    rows.push({ fonte_arquivo: name, data_base_fonte: snapshot, vencimento: due, vencimento_data: isoDate(due),
      documento, emissao, emissao_data: emissao ? isoDate(emissao) : null, cliente,
      valor, valor_numerico: Number(normalized), atraso_dias: atraso || null, conta_bancaria: conta || null });
  }
  if (!rows.length) throw new Error("Nenhum lançamento encontrado.");
  return { name, snapshot, rows };
}
