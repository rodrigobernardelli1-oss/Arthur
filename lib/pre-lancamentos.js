import { supabase } from "./supabase";

export const AREAS = [
  ["financeiro","💲 Financeiro"], ["producao","🏭 Produção e OS"],
  ["logistica","🚚 Logística e Veículos"], ["compras","📦 Compras e Estoque"],
  ["comercial","🤝 Comercial e Clientes"], ["auditoria","📊 Auditoria e Balanços"],
  ["arte","🎨 Conferência de Artes"]
];
export const areaName = key => AREAS.find(([k])=>k===key)?.[1] || key;
export const areaFromFolder = name => AREAS.find(([,label])=>label===name)?.[0] || null;
export function preLink(area, extra={}) {
  const p=new URLSearchParams();
  if(area)p.set("modulo",area);
  Object.entries(extra).forEach(([k,v])=>{if(v!==null && v!==undefined)p.set(k,String(v));});
  return "/pre-lancamentos"+(p.size?"?"+p.toString():"");
}
// Apenas cria a proposta. A operação só ocorre em arthur_decidir_acao após confirmação.
export async function criarPreLancamento(acao,dados,resumo) {
  const {data,error}=await supabase.auth.getUser();
  if(error || !data?.user) throw new Error("Entre novamente no Arthur.");
  const id=crypto.randomUUID();
  const {error:writeError}=await supabase.from("arthur_acoes_pendentes").insert({
    id,usuario_id:data.user.id,request_id:"pre-"+id,acao,dados,resumo,status:"pendente"
  });
  if(writeError) throw new Error(writeError.message);
  return id;
}
