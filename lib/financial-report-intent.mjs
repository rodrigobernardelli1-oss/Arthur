const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const months=["janeiro","fevereiro","marco","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
const iso=(y,m,d)=>String(y)+"-"+String(m).padStart(2,"0")+"-"+String(d).padStart(2,"0");
function valid(d){return /^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d+"T12:00:00Z"))&&new Date(d+"T12:00:00Z").toISOString().slice(0,10)===d;}
function period(s,year){
 const dates=[...s.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(20\d{2}))?\b/g)].map(m=>iso(m[3]||year,+m[2],+m[1]));
 if(dates.length>=2 && dates.slice(0,2).every(valid) && dates[0]<=dates[1])return [dates[0],dates[1]];
 const month=months.findIndex(m=>new RegExp("\\b"+m+"\\b").test(s));
 if(month>=0){const y=+(s.match(/\b20\d{2}\b/)?.[0]||year),last=new Date(Date.UTC(y,month+1,0)).getUTCDate();return [iso(y,month+1,1),iso(y,month+1,last)];}
 return null;
}
// Reconhece pedidos de relatório financeiro e continuações curtas do mesmo assunto.
export function financialReportIntent(message,history=[],today="2026-12-23",folder=""){
 const q=norm(message).trim();
 if((!/financeiro/i.test(norm(folder)) && !/\b(?:fechamento financeiro|relatorio financeiro|contas a pagar|pagamentos da empresa)\b/.test(q)) || /\b(?:registre|lance|lancar|exclua|baixe|atualize|pague|recebimentos)\b/.test(q))return null;
 const year=today.slice(0,4);
 const recent=(history||[]).filter(m=>m&&typeof m.content==="string").slice(-20).reverse();
 const prior=recent.find(m=>/\b(?:relatorio|fechamento|contas pagas|pagamentos|pdf)\b/.test(norm(m.content)) && period(norm(m.content),year));
 const previous=norm(prior?.content);
 const same=/\b(?:mesma forma|mesmo modelo|mesmo padrao|igual|tambem)\b/.test(q);
 const follow=/\b(?:pago|pagos|pagas|quitado|quitados)\b/.test(q) && /\b(?:sim|si|mas|entende|tudo|todos|somente|apenas)\b/.test(q);
 const followReport=/\b(?:relatorio|fechamento)\b/.test(q) && !!prior && /\b(?:pagamentos|pagas|pagos|baixas)\b/.test(previous) && !/\b(?:caixa|projecao|recebimentos)\b/.test(q);
 const direct=/\b(?:relatorio|fechamento|lista|liste|listar|mostre|passe|manda|mande|quero|preciso|envie|fazer|faca)\b/.test(q) && /\b(?:pagas|pagos|pagamentos|quitados|baixas|fechamento)\b/.test(q);
 if(!direct && !followReport && !(same && prior) && !(follow && prior))return null;
 const range=period(q,year)||((same||follow)&&prior?period(previous,year):null);
 if(!range)return null;
 const pdf=/\bpdf\b/.test(q)||((same||follow||followReport)&&recent.some(m=>/\bpdf\b/.test(norm(m.content))));
 const includeOpen=/\b(?:em aberto|abertas|abertos|fechamento|todas as contas|todas as situacoes)\b/.test(q) ||
   (same && (/\b(?:em aberto|abertas|fechamento|todas as contas)\b/.test(previous) || months.some(m=>q.includes(m))));
 return {from:range[0],to:range[1],pdf,includeOpen,mode:"paid",terms:[]};
}
export function isAcknowledgement(message){
 const s=norm(message).trim().replace(/[.!?,]+$/g,"");
 if(/^(?:ok|certo|entendi|beleza|valeu|obrigado|obrigada)[, ]+(?:depois|mais tarde) (?:eu )?(?:vou|irei) fazer (?:a |uma )?conferencia(?:[, ]+(?:obrigado|obrigada|valeu))?$/.test(s))return true;
 if(s.length>120 || /[?\n]/.test(s) || /\b(?:fa[cç]a|fazer|quero|preciso|manda|mande|envie|paguei|pago|paga|registre|lance|verifique|confira|quanto|qual|mas|por[eé]m)\b/.test(s))return false;
 return /^(?:ok|certo|entendi|beleza|valeu|obrigado|obrigada|combinado)(?:\b[\s,]*(?:depois|vou|irei|fazer|a|conferencia|obrigado|obrigada|valeu|mesmo|sim|certo|ok|entendi))*$/.test(s);
}

