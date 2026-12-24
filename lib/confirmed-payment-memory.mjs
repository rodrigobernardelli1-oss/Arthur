import {normalizeParty} from "./payment-title-identity.mjs";
import {cents,money} from "./payment-report.mjs";

export function paymentNotice(text) {
  const raw=String(text||"").trim();
  const q=normalizeParty(raw);
  if(!raw || raw.length>1500 || /[?]/.test(raw) ||
    /\b(?:nao|ainda falta|amanha|vou pagar|vou quitar|agendado|agendamento|estornado|foi cancelado|se eu pagar|simular|simule)\b/.test(q) ||
    /^(?:(?:me )?(?:passe|passa|mande|manda|mostre|liste|quero|qual|quais|quanto|o que|oque)|varredura|relatorio|como)\b/.test(q))return false;
  return /^(?:este|esta|esse|essa|isso|esses|essas)(?:\s+ja)?\s+(?:(?:foi|foram|esta|estao)\s+)?pag[oa]s?\b/.test(q) ||
    /^(?:(?:hoje|ontem|agora|eu|ja)\s+)*(?:paguei|quitei|pago|paga)\b/.test(q) ||
    /^vou (?:passar|mandar|enviar) o ?que paguei\b/.test(q) ||
    /^[\p{L}][\p{L}\d .&-]{1,95}\s+(?:pago|paga|quitado|quitada)[.!]?$/iu.test(raw) &&
      !/\b(?:mercado pago|comprovante pago|boleto pago)$/.test(q);
}

export function noticeDetails(line,date){
  const cleaned=String(line||"").trim();
  if(!paymentNotice(cleaned))return null;
  if(/\b13[º°o]?\b|d[eé]cimo/i.test(cleaned) && /\b(?:vou passar|pagamentos? do)\b/i.test(cleaned))return null;
  const amount=cents(cleaned.match(/(?:r\$\s*|valor(?: de)?\s*)?\b([\d.]+,\d{2})\b/i)?.[1]);
  const bank=cleaned.match(/\b(c[re]+sol(?:\s+(?:pj|pf))?|cressol(?:\s+(?:pj|pf))?|nubank|infinity|infiniti|caixa|mercado pago|cheque|dinheiro)\b/i)?.[0];
  const subject=cleaned
    .replace(/^(?:(?:hoje|ontem|agora|eu|j[aá])\s+)*(?:paguei|quitei|pago|paga)(?:\s+parcialmente)?\s*/i,"")
    .replace(/^(?:o|a|os|as)\s+/i,"")
    .replace(/\s+(?:(?:j[aá]\s+)?foi\s+)?(?:pago|paga|quitado|quitada)\s*[.!]?$/i,"")
    .replace(/\s+(?:(?:agora|hoje|ontem|parcialmente)\s*)+$|\s+(?:em|no dia|dia|vencimento|vence|via|pela?|no|na|documento|nf\b)\s+(?:\d{1,2}[\/\d-]*|pix|cress?ol|nubank|infinity|caixa|dinheiro|cheque).*$/i,"")
    .replace(/(?:\b(?:no |ao )?valor(?: de)?\s*|R\$\s*)?[\d.]+,\d{2}.*$/i,"")
    .replace(/\s+(?:hoje|ontem|agora|parcialmente)\b.*$/i,"")
    .replace(/[.!,:;]+$/,"").trim();
  const name=normalizeParty(subject);
  if(!name || name.length<3 || /^(?:este|esta|esse|essa|isso|esses|essas)\b/.test(name) || /^(?:esse|essa|isso|este|esta|o boleto|boleto|o titulo|titulo|os boletos|sim|confirmo)$/.test(name))return null;
  return {favorecido:/^(?:imposto )?simples nacional\b/.test(name)?"Simples Nacional":subject.slice(0,170),
    efetivado_em:date||null,valor:amount!=null&&amount>0?amount/100:null,banco:bank||null,
    parcial:/\bparcial(?:mente)?\b/.test(normalizeParty(cleaned)),
    documento:cleaned.match(/\b(?:documento|nf|boleto|guia)\s*[:#]?\s*([\d][\w./-]{2,})/i)?.[1]||null};
}
export const memoryColumns="id,chave,request_id,conversa_id,favorecido,documento,efetivado_em,vencimento,valor,banco,parcial,financeiro_id,confirmado_em,criado_em,atualizado_em";

function samePartyText(a,b){
  const x=normalizeParty(a),y=normalizeParty(b);
  return !!(x&&y&&(x===y||(" "+x+" ").includes(" "+y+" ")||(" "+y+" ").includes(" "+x+" ")));
}
const docKey=value=>normalizeParty(value).replace(/\s/g,"");
export function mergeConfirmedPayments(ledger,facts){
  const rows=ledger.map(row=>({...row})), seen=[];
  for(const fact of facts){
    if(!fact.efetivado_em||fact.valor==null)continue;
    const v=cents(fact.valor);
    const date=fact.efetivado_em;
    const duplicates=rows.filter(r=>r.date===date&&cents(r.valor)===v&&
      ((fact.financeiro_id!=null&&Number(fact.financeiro_id)===Number(r.id)&&r.source==="financeiro_lancamentos") ||
       (samePartyText(fact.favorecido,r.name||r.favorecido||r.fornecedor||r.descricao) &&
        (!r.documento||!fact.documento||docKey(r.documento)===docKey(fact.documento)))));
    if(duplicates.length===1 && fact.financeiro_id!=null &&
        duplicates[0].source==="financeiro_lancamentos" && String(duplicates[0].id)===String(fact.financeiro_id)){
      const linked=duplicates[0];
      linked.documento||=fact.documento;
      linked.vencimento||=fact.vencimento;
      linked.conta_bancaria||=fact.banco;
      linked.conversa_id||=fact.conversa_id;
    }
    if(duplicates.length || seen.some(o=>o.efetivado_em===date&&cents(o.valor)===v&&samePartyText(o.favorecido,fact.favorecido)&&
      (!o.documento||!fact.documento||docKey(o.documento)===docKey(fact.documento))))continue;
    rows.push({...fact,name:fact.favorecido,source:"arthur_memoria_pagamentos",date,status:fact.parcial?"Baixa parcial confirmada no chat":"Pago · confirmado no chat",conta_bancaria:fact.banco});
    seen.push(fact);
  }
  return rows;
}

export function memoryStatus(rows){
  if(!rows?.length)return "";
  const date=v=>v?v.split("-").reverse().join("/"):"data de pagamento não informada";
  return "**Pagamentos confirmados no chat**\n\n"+rows.map(r=>"• "+[
    "✅ "+r.favorecido,r.parcial?"Pagamento parcial":"Pago",date(r.efetivado_em),
    r.valor==null?"valor não informado":money(cents(r.valor)),r.documento?"Doc. "+r.documento:"",r.banco
  ].filter(Boolean).join(" · ")).join("\n");
}

export async function findConfirmedPaymentMemory(db,userId,query){
  const terms=query.terms||[];
  const output=[];
  const deadline=Date.now()+8000;
  try {
    let expected;
    for(let offset=0;Date.now()<deadline;){
      let request=db.from("arthur_memoria_pagamentos").select(memoryColumns,{count:"exact"})
        .eq("usuario_id",userId);
      if(query.from){
        request=request.or("and(efetivado_em.gte."+query.from+",efetivado_em.lte."+query.to+"),efetivado_em.is.null");
      }
      const {data,error,count}=await request.order("id").range(offset,offset+499);
      if(error || (expected!=null && count!=null && count!==expected))break;
      expected=count;
      for(const row of data||[]){
        const identity=normalizeParty([row.favorecido,row.documento].join(" "));
        const name=identity+(/\bsimples nacional\b/.test(identity)?" imposto impostos tributo guia das":"")+
          (/\b(?:13|decimo)\b/.test(identity)?" decimo terceiro 13 salario folha":"");
        if(terms.length && !terms.some(t=>name.includes(normalizeParty(t))))continue;
        if(query.from && !row.efetivado_em){
          const reported=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"})
            .format(new Date(row.confirmado_em));
          if(reported<query.from||reported>query.to)continue;
        }
        output.push(row);
      }
      offset+=(data||[]).length;
      if(offset>=count && count!=null || !data?.length)return {rows:output,coverage:{table:"Memória de pagamentos",complete:true,read:offset}};
    }
  } catch {}
  return {rows:output,coverage:{table:"Memória de pagamentos",complete:false,read:output.length}};
}
