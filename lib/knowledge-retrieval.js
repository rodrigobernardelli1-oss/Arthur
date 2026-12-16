// Busca documentos persistidos, mantendo identificadores e limites visíveis.
const STOP = new Set(("para como qual quais hoje ontem amanha amanhã essa esse isso este esta meu minha meus minhas uma uns das dos que com por sobre quero preciso favor mostrar mostre liste listar relatorio relatório relatorios relatórios atualizado atual atualizada pode voce você temos tenho tudo todos todas completo completa mais recente ultimo último ultima última dados informacoes informações arthur agente fazer feito feita ficou deles delas deles agora ainda apenas pelo pela entre forem seria").split(/\s+/));
export const normalizeKnowledge = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function knowledgeTerms(message, history = []) {
  const words = value => [...String(value || "").toLowerCase().matchAll(/[\p{L}\p{N}]{3,}/gu)]
    .map(m => m[0]).filter(w => !STOP.has(w) && !STOP.has(normalizeKnowledge(w)));
  let current = words(message);
  // Resgata o assunto anterior em perguntas de continuação curtas.
  if (current.length < 2 || /^(e|mas|entao|então|agora|quanto a|sobre isso)\b/i.test(String(message || "").trim())) {
    const previous = [...history].reverse().find(m => m.role === "user" && words(m.content).length);
    if (previous) current = [...current, ...words(previous.content).slice(0, 6)];
  }
  const seen = new Set();
  return current.filter(w => { const n=normalizeKnowledge(w); if(seen.has(n)) return false; seen.add(n); return true; })
    .slice(0, 12);
}
export function rankKnowledge(row, terms) {
  const text = String(row.conteudo || "");
  const lower = normalizeKnowledge(text);
  const title = normalizeKnowledge([row.titulo,row.arquivo_nome].join(" "));
  const tokens = terms.map(normalizeKnowledge);
  let score = 0; const positions = [];
  tokens.forEach((term, i) => {
    if (!term) return;
    const pos = lower.indexOf(term);
    if (pos >= 0) {
      score += 3 + Math.min(term.length, 10);
      let at = pos;
      for (let n=0; at>=0 && n<30; n++) { positions.push({ at, i }); at = lower.indexOf(term, at+term.length); }
    }
    if (title.includes(term)) score += 5;
  });
  let start = 0, best = -1;
  for (const p of positions) {
    const candidate = Math.max(0, p.at-550);
    const unique = new Set(positions.filter(x => x.at >= candidate && x.at < candidate+2800).map(x => x.i)).size;
    if (unique > best) { best=unique; start=candidate; }
  }
  return { ...row, score, excerpt: text.slice(start, start+3200), excerptStart: start, excerptEnd: Math.min(text.length,start+3200) };
}
function patterns(terms) {
  // A busca do PostgREST distingue acentos. Incluímos grafia original e normalizada.
  return [...new Set(terms.flatMap(w => [w, normalizeKnowledge(w)]))]
    .filter(w => /^[\p{L}\p{N}]+$/u.test(w));
}
async function fetchCandidates(db, folder, terms, cross = false) {
  const cap = cross ? 500 : 1500;
  const size = 250;
  const query = () => {
    let q = db.from("arthur_base_conhecimento").select("id,titulo,modulo,arquivo_nome,conteudo,criado_em", { count: "exact" })
      .eq("empresa_id","MEGA_SUL").eq("ativo",true);
    q = cross ? q.neq("modulo", folder) : q.eq("modulo", folder);
    const variants = patterns(terms);
    if (variants.length) q = q.or(variants.flatMap(w => ["search_text","titulo","arquivo_nome"].map(c => c+".ilike.%"+w+"%")).join(","));
    return terms.length ? q.order("id", { ascending: true }) : q.order("criado_em", { ascending: false }).order("id", { ascending: true });
  };
  try {
    const first = await query().range(0,size-1);
    if (first.error) return { rows: [], error: true, count: 0, capped: false };
    const rows = [...(first.data || [])], count = first.count ?? rows.length;
    const offsets = [];
    for(let offset=size;offset<Math.min(count,cap);offset+=size) offsets.push(offset);
    const pages = await Promise.all(offsets.map(offset => query().range(offset,Math.min(offset+size,cap)-1)));
    let error = false;
    for (const page of pages) { if(page.error) error=true; else rows.push(...(page.data || [])); }
    return { rows, count, error, capped: count > cap };
  } catch { return { rows: [], error: true, count: 0, capped: false }; }
}
export async function retrieveKnowledge(db, folder, message, history = []) {
  const terms = knowledgeTerms(message, history);
  const full = /\b(tudo|todos|todas|completo|completa|integral|relação completa)\b/i.test(String(message));
  // Sem termos específicos, apenas o setor ativo fornece contexto geral.
  const broad = full || /relat[oó]rio|recente|[uú]ltim|hist[oó]rico|resumo/i.test(String(message));
  const crossTerms = terms.filter(w => w.length >= 5 || /^\d{3,}$/.test(w)).slice(0, 8);
  const empty = { rows: [], count: 0, error: false, capped: false };
  const results = await Promise.all([
    terms.length || broad ? fetchCandidates(db, folder, terms) : Promise.resolve(empty),
    crossTerms.length ? fetchCandidates(db, folder, crossTerms, true) : Promise.resolve(empty)
  ]);
  const rows = [...new Map(results.flatMap(r=>r.rows).map(r=>[r.id,r])).values()];
  const ranked = rows.map(r=>rankKnowledge(r,terms)).filter(r=>!terms.length || r.score>0)
    .sort((a,b)=>b.score-a.score || String(b.criado_em).localeCompare(String(a.criado_em)));
  const selected = ranked.slice(0, full ? 24 : 12);
  const excerpts = selected.map(r =>
    "[Fonte "+r.id+" · "+r.modulo+" · "+r.titulo+" · arquivo "+(r.arquivo_nome || "não informado")+
    " · registro/importação "+(r.criado_em || "sem data")+" · trecho "+r.excerptStart+"-"+r.excerptEnd+"]\n"+r.excerpt
  ).join("\n\n");
  return { excerpts, terms, selected: selected.length, matched: ranked.length,
    error: results.some(r=>r.error), capped: results.some(r=>r.capped),
    noSpecificTerms: !terms.length };
}
