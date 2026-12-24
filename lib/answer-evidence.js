import { normalizeKnowledge, cleanKnowledgeContent } from "./knowledge-retrieval.js";

const REPORT = /\b(relatorio|relatorios|resumo|balanco|balancos|panorama|situacao geral|posicao geral|tudo|todos|todas|completo|completa|programacao|fluxo de caixa|projecao|sobra|sobraria|faltam|previsao|provisoes|comparar|compare|conferir|conferencia|concilia(?:cao|r))\b/;
const FOLLOW = /^(?:e |mas |entao |agora |quanto a |sobre isso|o mais recente|qual o mais recente)/;
const DOMAIN = [
  ["financeiro", /\b(financeiro|simples nacional|guia\s+das|darf|inss|fgts|tributos?|impostos?|caixa|pagar|receber|pagamentos?|recebimentos?|saldo|provisoes|boletos?)\b/],
  ["producao", /\b(producao|ordens?|montagem|sacolas?|os\s*(?:[:#-]\s*)?\d+)\b/],
  ["logistica", /\b(logistica|fretes?|veiculos?|motoristas?|entregas?|cotacoes?|abastecimentos?|combustivel|combustiveis|quilometragem)\b/],
  ["compras", /\b(compras?|estoque|materiais?|cordoes?)\b/],
  ["comercial", /\b(comercial|prospeccao|orcamentos?)\b/],
  ["auditoria", /\b(auditoria|balancos?)\b/],
  ["arte", /\b(artes?|gabarito|parecer)\b/]
];

export function requestProfile(message, folder = "", history = []) {
  const text = normalizeKnowledge(message);
  const folderText = normalizeKnowledge(folder);
  const explicit = DOMAIN.filter(([, re]) => re.test(text)).map(([name]) => name);
  const fallback = DOMAIN.find(([, re]) => re.test(folderText))?.[0] || "financeiro";
  const previous = [...history].reverse().find(m => m.role === "user");
  const prior = previous && FOLLOW.test(text) ? DOMAIN.filter(([, re]) => re.test(normalizeKnowledge(previous.content))).map(([name]) => name) : [];
  if (/\bDAS\b/.test(String(message)) && !explicit.includes("financeiro")) explicit.push("financeiro");
  if (/\bOS\b/.test(String(message)) && !explicit.includes("producao")) explicit.push("producao");
  const domains = [...new Set(explicit.length ? explicit : prior.length ? prior : [fallback])];
  const comprehensive = REPORT.test(text) || (FOLLOW.test(text) && !!previous && REPORT.test(normalizeKnowledge(previous.content)));
  return { domains, comprehensive };
}

export const DOMAIN_SOURCES = {
  financeiro: ["financeiro_lancamentos", "pagamentos_confirmados_chat", "contas_pagar", "contas_receber", "saldo_caixa", "retiradas"],
  producao: ["ordens_memoria", "ordens_producao", "compras_cordoes", "registros_operacionais"],
  logistica: ["fretes", "registros_operacionais"],
  compras: ["compras_cordoes", "registros_operacionais"],
  comercial: ["registros_operacionais"],
  auditoria: ["registros_operacionais"],
  arte: ["conferencias_arte", "ordens_producao", "registros_operacionais"]
};

// Mantém cada linha íntegra e explicita a cobertura de cada fonte.
export function packEvidence(results, budget = 80000) {
  const valid = results.filter(r => r && !r.error && Array.isArray(r.rows));
  const errors = results.filter(r => r?.error).map(r => r.source || "fonte indisponível");
  const perSource = Math.max(2000, Math.floor((budget - 2000) / Math.max(1, valid.length)));
  const sections = valid.map(r => {
    const header = { source: r.source, snapshot_date: r.snapshot_date || null, count: r.count ?? r.rows.length,
      notice: r.notice || null, filters: r.filters || null };
    const rows = [];
    let size = 0;
    for (const row of r.rows) {
      const encoded = JSON.stringify(row);
      if (size + encoded.length > perSource) break;
      rows.push(row);
      size += encoded.length + 1;
    }
    return { ...header, included: rows.length, incomplete: (r.count ?? r.rows.length) > rows.length, rows };
  });
  return { sections, errors };
}

export function historicalEvidence(rows, maxChars = 60000, terms = []) {
  let used = 0;
  const sections = [];
  const tokens = terms.map(normalizeKnowledge).filter(t=>t.length >= 3);
  for (const row of rows || []) {
    const text = cleanKnowledgeContent(row.conteudo || row.excerpt);
    if (!text) continue;
    const available = Math.min(maxChars - used, 12000);
    if (available < 500) break;
    let content = text;
    if (text.length > available && tokens.length) {
      const lines = text.split(/\r?\n/);
      const ranges = [];
      lines.forEach((line,i)=>{
        if (!tokens.some(t=>normalizeKnowledge(line).includes(t))) return;
        const start=Math.max(0,i-4), end=Math.min(lines.length,i+5);
        const last=ranges.at(-1);
        if (last && start <= last.end) last.end=Math.max(last.end,end);
        else ranges.push({start,end});
      });
      if (ranges.length) content=ranges.map(r=>lines.slice(r.start,r.end).join("\n")).join("\n…\n");
    }
    const body = content.slice(0, available);
    sections.push({ title: row.titulo || row.arquivo_nome || "Documento", file: row.arquivo_nome || null,
      date: row.document_date || null, content: body, truncated: body.length < text.length });
    used += body.length;
  }
  return sections;
}

// Corrige somente a classificação explícita de uma previsão futura na mesma linha.
export function validateAnswerDates(answer, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return answer;
  return String(answer || "").split("\n").map(line=>{
    if (!/previs[aã]o\s+vencida/i.test(line)) return line;
    const dates=[...line.matchAll(/\b(\d{2})\/(\d{2})\/(\d{4})\b/g)];
    if (dates.length !== 1) return line;
    const [,day,month,year]=dates[0];
    if (year+"-"+month+"-"+day <= today) return line;
    return line.replace(/🔴\s*(?=previs[aã]o\s+vencida)/i,"🔎 ")
      .replace(/previs[aã]o\s+vencida/gi,"Previsão futura · etapa a confirmar");
  }).join("\n");
}


// Recupera linhas completas e correções em documentos financeiros relacionados.
export function financialEvidence(rows, terms = [], maxChars = 60000) {
  const tokens = [...new Set(terms.map(normalizeKnowledge).filter(t => t.length >= 3))];
  if (!tokens.length) return historicalEvidence(rows, maxChars);
  const ranked = [...(rows || [])].sort((a, b) =>
    String(b.document_date || "").localeCompare(String(a.document_date || "")) || (b.score || 0) - (a.score || 0));
  const sections = [];
  let used = 0;
  for (const row of ranked) {
    if (used >= maxChars - 500) break;
    const lines = cleanKnowledgeContent(row.conteudo || row.excerpt).split(/\r?\n/);
    const ranges = [];
    lines.forEach((line, i) => {
      const normalized = normalizeKnowledge(line);
      if (!tokens.some(t => normalized.includes(t))) return;
      const start = Math.max(0, i - 2), end = Math.min(lines.length, i + 4);
      const last = ranges.at(-1);
      if (last && start <= last.end) last.end = Math.max(last.end, end);
      else ranges.push({ start, end });
    });
    if (!ranges.length) continue;
    const content = ranges.map(r => lines.slice(r.start, r.end).join("\n")).join("\n…\n");
    const limit = Math.min(16000, maxChars - used);
    const body = content.slice(0, limit);
    sections.push({ title: row.titulo || row.arquivo_nome || "Documento", file: row.arquivo_nome || null,
      date: row.document_date || null, content: body, truncated: body.length < content.length });
    used += body.length;
    if (sections.length >= 16) break;
  }
  return sections;
}
