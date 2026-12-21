import { knowledgeTerms, normalizeKnowledge, cleanKnowledgeContent } from "./knowledge-retrieval.js";

const GENERIC = new Set("valor valores atelie atelier atelies ateliers pago paga paguei pagamento pagamentos saldo possui existe encontrar encontrou encontrado registros registro lancamento lancamentos fornecedor fornecedores cliente clientes referencia documento informacao informacoes sobre quanto custa custo custos detalhes trabalho trabalhos pendente pendentes".split(" "));

export function conversationTerms(message, history = []) {
  return knowledgeTerms(message, history).map(normalizeKnowledge)
    .filter(w=>w.length>=3 && !GENERIC.has(w) && /^[a-z0-9]+$/.test(w)).slice(0,6);
}

export function rankConversationMessage(row, terms) {
  const text=normalizeKnowledge(row.conteudo);
  const hits=terms.filter(w=>text.includes(w) || (w.length>=7 && text.includes(w.slice(0,4))));
  const score=hits.reduce((n,w)=>n+(text.includes(w)?Math.min(w.length,12):2),0);
  return {...row, score, hits};
}

export function relevantExcerpt(content, terms, max=4200) {
  const original=cleanKnowledgeContent(content);
  if (original.length<=max) return original;
  // Preserve line boundaries so amounts and dates surrounding a match stay together.
  const normalized=normalizeKnowledge(original);
  let best=0, bestScore=-1;
  for (const term of terms) {
    let index=normalized.indexOf(term), count=0;
    while(index>=0 && count++<60) {
      const start=Math.max(0,index-Math.floor(max/3));
      const slice=normalized.slice(start,start+max);
      const score=terms.filter(t=>slice.includes(t)).length;
      if(score>bestScore) {bestScore=score; best=start;}
      index=normalized.indexOf(term,index+term.length);
    }
  }
  return (best?"…\n":"")+original.slice(best,best+max)+(best+max<original.length?"\n…":"");
}

export async function retrieveConversationHistory(db, userId, message, history=[]) {
  const terms=conversationTerms(message,history);
  const empty={terms, excerpts:"", error:false, capped:false, rows:[]};
  if(!userId || !terms.length) return empty;
  const fields="id,conversa_id,request_id,papel,conteudo,criado_em";
  try {
    // Search both sides of every private conversation, including other folders.
    const results=await Promise.all(terms.map(async term=>{
      const original=knowledgeTerms(message,history).find(w=>normalizeKnowledge(w)===term) || term;
      const variants=[...new Set([term, original, ...(term.length>=7?[term.slice(0,4)]:[])])];
      const q=db.from("arthur_mensagens").select(fields)
        .eq("usuario_id",userId)
        .or(variants.map(v=>"conteudo.ilike.%"+v+"%").join(","))
        .order("criado_em",{ascending:false}).limit(100);
      return await q;
    }));
    const unique=[...new Map(results.flatMap(r=>r.data||[]).map(r=>[r.id,r])).values()];
    const ranked=unique.map(r=>rankConversationMessage(r,terms))
      .filter(r=>r.score>0)
      .sort((a,b)=>b.score-a.score || String(b.criado_em).localeCompare(String(a.criado_em)));
    const selected=ranked.slice(0,32);
    if(!selected.length) return {...empty,error:results.some(r=>r.error),capped:results.some(r=>(r.data||[]).length>=100)};
    const chatIds=[...new Set(selected.map(r=>r.conversa_id).filter(Boolean))];
    const requestIds=[...new Set(selected.map(r=>r.request_id).filter(Boolean))];
    const [chats,pairs]=await Promise.all([
      chatIds.length?db.from("arthur_conversas").select("id,titulo,pasta").eq("usuario_id",userId).in("id",chatIds):Promise.resolve({data:[]}),
      requestIds.length?db.from("arthur_mensagens").select(fields).eq("usuario_id",userId).in("request_id",requestIds).limit(128):Promise.resolve({data:[]})
    ]);
    const metadata=new Map((chats.data||[]).map(r=>[r.id,r]));
    const all=[...new Map([...selected,...(pairs.data||[])].map(r=>[r.id,r])).values()]
      .filter(r=>metadata.has(r.conversa_id));
    const excerpts=all.map(r=>{
      const chat=metadata.get(r.conversa_id);
      return "[Conversa "+(chat.titulo||"sem título")+" · "+(chat.pasta||"setor não informado")+" · "+r.papel+" · "+(r.criado_em||"data não informada")+"]\n"+relevantExcerpt(r.conteudo,terms);
    }).join("\n\n").slice(0,60000);
    return {terms,excerpts,rows:all,error:results.some(r=>r.error)||Boolean(chats.error||pairs.error),
      capped:results.some(r=>(r.data||[]).length>=100)||ranked.length>32};
  } catch { return {...empty,error:true}; }
}

export function formatConversationAnswer(rows, terms) {
  const passages=[];
  for(const row of rows||[]) {
    const lines=cleanKnowledgeContent(row.conteudo).split(/\n+/).map(s=>s.trim())
      .filter(s=>s.length>=8 && s.length<=1000 && !/^#{1,6}\s|^[-|:\s]+$/.test(s));
    for(const line of lines) {
      const n=normalizeKnowledge(line);
      if(!terms.some(t=>n.includes(t)) || !/(?:R\$\s*[\d.]+,\d{2}|\d{2}\/\d{2}\/\d{4}|pago|aberto|venc)/i.test(line)) continue;
      passages.push(line.replace(/\*\*/g,"").replace(/^[-*•]\s*/,""));
    }
  }
  const unique=[...new Set(passages)].slice(0,6);
  return unique.length ? "No histórico da conversa constam estas referências, sujeitas à confirmação da posição atual.\n\n"+unique.map(s=>"• "+s).join("\n") : "";
}

export function findNamedValues(rows, terms) {
  if(terms.length!==1 || terms[0].length<4) return [];
  const term=terms[0].replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  const pattern=new RegExp("\\b"+term+"(?:\\s+[a-z]{2,}){0,2}\\s*(?:[·:|—–-]\\s*)?(?:[🔴🟡✅⏳]\\s*)?(?:(?:em atraso|em aberto|a pagar|pago|paga|pendente)\\s*)?(?:[·:|—–-]\\s*)?(?:r\\$\\s*)?(\\d{1,3}(?:\\.\\d{3})*,\\d{2}|\\d+,\\d{2})","giu");
  const found=[];
  for(const row of rows||[]) {
    const raw=String(row.conteudo||"").replace(/<[^>]*>/g," ");
    const normalized=normalizeKnowledge(raw);
    for(const m of normalized.matchAll(pattern)) {
      const before=normalized.slice(Math.max(0,m.index-160),m.index);
      const dates=[...before.matchAll(/\b(\d{2})\/(\d{2})(?:\/(20\d{2}))?\b/g)];
      const d=dates.at(-1);
      const date=d ? (d[3]||"0000")+"-"+d[2]+"-"+d[1] : "";
      found.push({value:m[1],date,dateLabel:d?d[0]:"",quote:raw.slice(m.index,m.index+m[0].length).trim(),
        source:row.titulo||"Conversa",context:raw.slice(Math.max(0,m.index-90),Math.min(raw.length,m.index+m[0].length+65))});
    }
  }
  return [...new Map(found.sort((a,b)=>b.date.localeCompare(a.date)).map(x=>[x.value,x])).values()];
}

