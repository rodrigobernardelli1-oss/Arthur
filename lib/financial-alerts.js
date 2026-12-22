// Contas operacionais e registros legados são conciliados por documento, favorecido, data e valor.
const norm=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/\s+/g," ");
const active=new Set(["aberto","em aberto","a pagar","pendente","confirmado","programado","vencido"]);
const closed=new Set(["pago","paga","pago (informado)","quitado","quitada","cancelado","cancelada","recebido"]);
function key(r) {
  const vendor=norm(r.favorecido||r.fornecedor), doc=norm(r.documento);
  if (!vendor || !r.vencimento || !Number.isFinite(Number(r.valor))) return null;
  return JSON.stringify([vendor,doc,r.vencimento,Number(r.valor).toFixed(2)]);
}
async function readPages(make) {
  const rows=[];
  for (let start=0;start<20000;start+=500) {
    const {data,error}=await make().order("id").range(start,start+499);
    if (error) throw error;
    rows.push(...(data||[]));
    if ((data||[]).length<500) return rows;
  }
  throw new Error("Limite de títulos excedido");
}
export async function listPayables(db,today,cutoff) {
  const [ledger,legacy]=await Promise.all([
    readPages(()=>db.from("financeiro_lancamentos").select("id,tipo,descricao,favorecido,documento,valor,vencimento,status,conta_bancaria,observacao")
      .in("tipo",["conta_pagar","salario","retirada"]).not("vencimento","is",null).lte("vencimento",cutoff)),
    readPages(()=>db.from("contas_pagar").select("id,fornecedor,documento,valor,vencimento,status")
      .not("vencimento","is",null).lte("vencimento",cutoff))
  ]);
  const byKey=new Map(),unmatched=[];
  function add(r,source) {
    const item={id:r.id,source,fornecedor:r.favorecido||r.fornecedor||r.descricao||"Sem nome",
      documento:r.documento||null,valor:Number(r.valor),vencimento:r.vencimento,status:norm(r.status),banco:r.conta_bancaria||null,descricao:r.descricao||null,observacao:r.observacao||null};
    const k=key({...r,favorecido:r.favorecido||r.fornecedor||r.descricao});
    if (!k) {unmatched.push(item);return;}
    const group=byKey.get(k)||[];
    group.push(item);byKey.set(k,group);
  }
  ledger.forEach(r=>add(r,"financeiro"));legacy.forEach(r=>add(r,"contas_pagar"));
  let uncertain=0;const rows=[];
  function consider(items) {
    // Uma baixa explícita em qualquer fonte correspondente impede novo alerta.
    if(items.some(r=>closed.has(r.status)))return;
    const preferred=items.some(r=>r.source==="financeiro")?items.filter(r=>r.source==="financeiro"):items;
    const states=new Set(preferred.map(r=>active.has(r.status)?"open":closed.has(r.status)?"closed":"unknown"));
    if (states.size!==1||states.has("unknown")) {uncertain+=preferred.length;return;}
    if (preferred.length>1 && !preferred[0].documento) {uncertain+=preferred.length;return;}
    if (states.has("open")) rows.push(preferred[0]);
  }
  byKey.forEach(consider);unmatched.forEach(r=>consider([r]));
  rows.sort((a,b)=>a.vencimento.localeCompare(b.vencimento));
  return {rows,uncertain,available:ledger.length+legacy.length>0,
    over:rows.filter(r=>r.vencimento<today).length,today:rows.filter(r=>r.vencimento===today).length,
    up:rows.filter(r=>r.vencimento>today).length};
}
