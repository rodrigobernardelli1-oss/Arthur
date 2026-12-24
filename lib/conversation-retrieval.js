import {scanSourcePages} from "./global-search.js";
import { knowledgeTerms, normalizeKnowledge, cleanKnowledgeContent } from "./knowledge-retrieval.js";

const GENERIC = new Set("valor valores atelie atelier atelies ateliers pago paga paguei pagamento pagamentos saldo possui existe encontrar encontrou encontrado registros registro lancamento lancamentos fornecedor fornecedores cliente clientes referencia documento informacao informacoes sobre quanto custa custo custos detalhes trabalho trabalhos pendente pendentes".split(" "));

export function conversationTerms(message, history = []) {
  return knowledgeTerms(message, history).map(normalizeKnowledge)
    .filter(w=>w.length>=3 && !GENERIC.has(w) && /^[a-z0-9]+$/.test(w)).slice(0,12);
}

export function rankConversationMessage(row, terms) {
  const text=normalizeKnowledge(row.conteudo);
  const hits=terms.filter(w=>text.includes(w) || (w.length>=7 && text.includes(w.slice(0,4))));
  const score=hits.reduce((n,w)=>n+(text.includes(w)?Math.min(w.length,12):2),0);
  const explicitUserUpdate=score>0&&row.papel==="user"&&
    /\b(?:paguei|quitei|pago|paga|registrei|lancei|entreguei|abasteci|corrigi|confirmo|foi pago|foi entregue|ja foi)\b/.test(text);
  const dated=/^20(?!00)\d{2}-/.test(String(row.criado_em||""));
  return {...row, score:score+(explicitUserUpdate?3:0)+(dated&&score>0?1:0), hits};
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
  const empty={terms,excerpts:"",error:false,capped:false,rows:[]};
  if(!userId || !terms.length)return empty;
  const rows=[];let complete=false;
  try {
    for await(const page of scanSourcePages(db,"historico_conversas",userId,terms,Date.now()+55000)) {
      if(page.type==="page")rows.push(...page.rows);
      if(page.type==="complete")complete=true;
    }
    const ids=[...new Set(rows.map(r=>r.conversa_id).filter(Boolean))];
    const requests=[...new Set(rows.map(r=>r.request_id).filter(Boolean))];
    const metadata=new Map(), all=new Map(rows.map(r=>[r.id,r]));
    let error=!complete;
    for(let i=0;i<ids.length;i+=100) {
      const r=await db.from("arthur_conversas").select("id,titulo,pasta").eq("usuario_id",userId).in("id",ids.slice(i,i+100));
      if(r.error)error=true;
      for(const chat of r.data||[])metadata.set(chat.id,chat);
    }
    for(let i=0;i<requests.length;i+=100) {
      const r=await db.from("arthur_mensagens").select("id,conversa_id,request_id,papel,conteudo,criado_em")
        .eq("usuario_id",userId).in("request_id",requests.slice(i,i+100));
      if(r.error)error=true;
      for(const row of r.data||[])all.set(row.id,row);
    }
    const ordered=[...all.values()].filter(r=>metadata.has(r.conversa_id))
      .map(r=>rankConversationMessage(r,terms))
      .sort((a,b)=>b.score-a.score || String(b.criado_em).localeCompare(String(a.criado_em)));
    let excerpts="",included=0;
    for(const row of ordered) {
      const chat=metadata.get(row.conversa_id);
      const timestamp=/^20(?!00)\d{2}-/.test(String(row.criado_em||""))?row.criado_em:"data de mensagem não recuperada";
      const passage=relevantExcerpt(row.conteudo,terms);
      const text="[Conversa "+(chat.titulo||"sem título")+" · "+(chat.pasta||"setor não informado")+" · "+row.papel+" · "+timestamp+"]\n"+passage+"\n\n";
      if(excerpts.length+text.length>90000)continue;
      excerpts+=text;included++;
    }
    return {terms,excerpts,rows:ordered,error,capped:included<ordered.length,matched:ordered.length,included};
  } catch {return {...empty,error:true};}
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
  return unique.length ? "Referências localizadas na conversa\n\n"+unique.map(s=>"• "+s).join("\n") : "";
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


