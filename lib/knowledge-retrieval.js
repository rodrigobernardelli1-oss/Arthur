// Recupera fontes por assunto e privilegia a versão documental mais recente.
const STOP = new Set(("mais recente recentes atualizado atualizada atual ultimos últimas últimos para como qual quais hoje ontem amanha amanhã essa esse isso este esta meu minha meus minhas uma uns das dos que com por sobre quero preciso favor mostrar mostre liste listar relatorio relatório relatorios relatórios atualizado atual atualizada pode voce você temos tenho tudo todos todas completo completa mais recente ultimo último ultima última dados informacoes informações arthur agente fazer feito feita ficou deles delas agora ainda apenas pelo pela entre forem seria arquivo arquivos fonte fontes cite valor valores atelie ateliê atelier atelies ateliês ateliers consultar consulte banco base conhecimento financeiro sempre bem organizado organizada organizados organizadas organize organizacao formato formate formatado tabela tabelas colunas emoji emojis bonito bonita bonitinho ordem cronologica subtotais").split(/\s+/));
export const normalizeKnowledge = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function knowledgeTerms(message, history = []) {
  const words = value => [...String(value || "").toLowerCase().matchAll(/[\p{L}\p{N}]{3,}/gu)]
    .map(m => m[0]).filter(w => !STOP.has(w) && !STOP.has(normalizeKnowledge(w)));
  let current = words(message);
  if (/\bateli[eê]s?\b|\bateliers?\b/i.test(String(message || ""))) {
    const match = String(message).match(/\bateli[eê]s?\b|\bateliers?\b/i);
    if (match) current.push(match[0].toLowerCase());
  }
  if (current.length === 0 || /^(e|mas|entao|então|agora|quanto a|sobre isso)\b/i.test(String(message || "").trim())) {
    const previous = [...history].reverse().find(m => m.role === "user" && words(m.content).length);
    if (previous) current = [...current, ...words(previous.content).slice(0, 6)];
  }
  const seen = new Set();
  return current.filter(w => {
    const n=normalizeKnowledge(w).replace(/^ateliers?$/, "atelie").replace(/^atelies$/, "atelie");
    if(seen.has(n)) return false;
    seen.add(n); return true;
  }).slice(0, 12);
}
export function documentDate(row) {
  // A data no nome/título representa a posição; a importação é apenas desempate.
  const title = [row.arquivo_nome, row.titulo].join(" ");
  const iso = title.match(/(?:^|[^0-9])(20\d{2})[-_](\d{2})[-_](\d{2})(?![0-9])/);
  const br = title.match(/\b(\d{2})[\/-](\d{2})[\/-](20\d{2})\b/);
  const date = iso ? iso[1]+"-"+iso[2]+"-"+iso[3] : br ? br[3]+"-"+br[2]+"-"+br[1] : "";
  return /^20\d\d-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(date) ? date : "";
}
// Remove envelopes de importação antes de classificar ou apresentar o conteúdo.
export function cleanKnowledgeContent(value) {
  return String(value||"").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"")
    .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi,"\n").replace(/<[^>]+>/g," ")
    .replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&")
    .split(/\r?\n/).filter(line=>{
      const s=line.trim();
      return !/^(?:#{1,6}\s*)?(?:hist[oó]rico (?:chatgpt|recuperado)|origem|captura|papel|parte|arquivo_nome|m[oó]dulo|t[ií]tulo|conte[uú]do|url|request_id|data_sint[eé]tica)\s*(?:[:·—/]|$)/i.test(s)
        && !/^registro hist[oó]rico[. ·-]/i.test(s)
        && !/https?:\/\/(?:chatgpt\.com|chat\.openai\.com)\//i.test(s)
        && !/\b(?:supabase|openai|gemini|postgrest|banco de dados|provedor de ia|modelo de ia)\b/i.test(s)
        && !/^(?:[-*]\s*)?(?:c[oó]digo|request_id|search_text|arquivo_nome)\s*:/i.test(s);
    }).join("\n").trim();
}

export function formatKnowledgeAnswer(rows, terms) {
  const tokens=[...new Set((terms||[]).map(normalizeKnowledge).filter(t=>t.length>=3))];
  if (!tokens.length) return "";
  const passages=[];
  for (const row of (rows||[]).slice(0,5)) {
    const body=cleanKnowledgeContent(row.excerpt||row.conteudo);
    const lines=body.split(/\n+/).map(s=>s.trim()).filter(s=>s.length>=12 && s.length<=1200
      && !/^[-|:\s]+$/.test(s) && !/^#{1,6}\s/.test(s)
      && !/^(?:vou |posso |combinado|entendido|se quiser|deseja |quer que )/i.test(s));
    for (const line of lines) {
      const n=normalizeKnowledge(line);
      const hits=tokens.filter(t=>n.includes(t)).length;
      if (!hits) continue;
      const text=line.replace(/^\s*\|/,"").replace(/\|\s*$/,"").replace(/\s*\|\s*/g," · ")
        .replace(/^\s*[-*•]\s*/,"").replace(/\*\*/g,"").trim();
      if (text.length>=12) passages.push({text,hits,date:row.document_date||"",score:row.score||0});
    }
  }
  passages.sort((a,b)=>b.hits-a.hits || String(b.date).localeCompare(String(a.date)) || b.score-a.score);
  const unique=[...new Map(passages.map(p=>[normalizeKnowledge(p.text),p])).values()].slice(0,5);
  if (!unique.length) return "";
  return "Encontrei estas informações relacionadas ao pedido:\n\n"+unique.map(p=>"• "+p.text+(p.date?" · Referência "+p.date.split("-").reverse().join("/"):"")).join("\n");
}

export function rankKnowledge(row, terms) {
  const text = cleanKnowledgeContent(row.conteudo), lower = normalizeKnowledge(text);
  const title = normalizeKnowledge([row.titulo,row.arquivo_nome].join(" "));
  const tokens = terms.map(normalizeKnowledge);
  let score = 0;
  const positions = [];
  tokens.forEach((term, i) => {
    if (!term) return;
    const pos = lower.indexOf(term);
    if (pos >= 0) {
      score += 3 + Math.min(term.length, 10);
      let at = pos;
      for (let n=0; at>=0 && n<40; n++) { positions.push({ at, i }); at=lower.indexOf(term, at+term.length); }
    }
    if (title.includes(term)) score += 5;
  });
  let start = 0, best = -1;
  for (const p of positions) {
    const candidate = Math.max(0, p.at-500);
    const unique = new Set(positions.filter(x=>x.at>=candidate && x.at<candidate+2800).map(x=>x.i)).size;
    if (unique>best) { best=unique; start=candidate; }
  }
  return { ...row, score, document_date: documentDate(row), excerpt: text.slice(start,start+3200), excerptStart:start, excerptEnd:Math.min(text.length,start+3200) };
}
function patterns(terms) {
  return [...new Set(terms.flatMap(w => {
    const n=normalizeKnowledge(w);
    return /^atelie(s)?$|^atelier(s)?$/.test(n) ? [w,n,"atelie","atelies","ateliê","ateliês","atelier","ateliers"] : [w,n];
  }))].filter(w=>/^[\p{L}\p{N}]+$/u.test(w));
}
async function fetchCandidates(db, folder, terms, mode) {
  const cap = mode === "recent" ? 60 : mode === "cross" ? 80 : 160;
  try {
    let q = db.from("arthur_base_conhecimento")
      .select("id,titulo,modulo,arquivo_nome,conteudo,criado_em")
      .eq("empresa_id","MEGA_SUL").eq("ativo",true);
    q = mode === "cross" ? q.neq("modulo",folder) : q.eq("modulo",folder);
    const variants = patterns(terms);
    if (mode !== "recent" && variants.length)
      q=q.or(variants.flatMap(w=>["search_text","titulo","arquivo_nome","conteudo"].map(c=>c+".ilike.%"+w+"%")).join(","));
    const {data,error,count}=await q.order("criado_em",{ascending:false}).order("id",{ascending:false}).limit(cap + 1);
    return {rows:(data||[]).slice(0,cap),error:Boolean(error),count:(data||[]).length,capped:(data||[]).length>cap};
  } catch { return {rows:[],error:true,count:0,capped:false}; }
}
export async function retrieveKnowledge(db, folder, message, history = []) {
  const terms=knowledgeTerms(message,history);
  const broad=/relat[oó]rio|recente|[uú]ltim|hist[oó]rico|resumo|\btudo\b|\btodos\b|completo/i.test(message);
  const results=await Promise.all([
    terms.length ? fetchCandidates(db,folder,terms,"local") : Promise.resolve({rows:[],count:0}),
    terms.length ? fetchCandidates(db,folder,terms.filter(w=>w.length>=4),"cross") : Promise.resolve({rows:[],count:0}),
    broad || !terms.length ? fetchCandidates(db,folder,[],"recent") : Promise.resolve({rows:[],count:0})
  ]);
  const rows=[...new Map(results.flatMap(r=>r.rows).map(r=>[r.id,r])).values()];
  const ranked=rows.map(r=>rankKnowledge(r,terms)).filter(r=>r.score>0 || broad || !terms.length)
    .sort((a,b)=>{
      // A relevância mínima evita que um arquivo recente sem relação domine a consulta.
      const band = r => Math.floor(r.score/20);
      return band(b)-band(a) || String(b.document_date||b.criado_em||"").localeCompare(String(a.document_date||a.criado_em||"")) || b.score-a.score;
    });
  const selected=ranked.slice(0,broad?32:12);
  const excerpts=selected.map(r=>"[Fonte "+r.id+" · "+r.modulo+" · "+r.titulo+" · arquivo "+(r.arquivo_nome||"não informado")+
    " · posição "+(r.document_date||"não informada")+" · importação "+(r.criado_em||"sem data")+"]\n"+r.excerpt).join("\n\n");
  return {excerpts,terms,selected:selected.length,matched:ranked.length,error:results.some(r=>r.error),
    capped:results.some(r=>r.capped),noSpecificTerms:!terms.length,rows:selected,candidates:ranked};
}


