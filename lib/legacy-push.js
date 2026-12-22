import {financialNotification} from "./push-format";
import {money} from "./push-server";
export async function balances(db) {
  const [initial,view]=await Promise.all([
    db.from("financeiro_lancamentos").select("conta_bancaria").eq("tipo","saldo_inicial").neq("status","cancelado").not("conta_bancaria","is",null).limit(1000),
    db.from("v_arthur_saldo_caixa").select("conta_bancaria,saldo,atualizado_ate").limit(1000)
  ]);
  if (initial.error || view.error) throw new Error("Balance query failed");
  const known=new Set((initial.data||[]).map(r=>r.conta_bancaria));
  return (view.data||[]).filter(r=>known.has(r.conta_bancaria) && Number.isFinite(Number(r.saldo)));
}
export function payload(p,d,b) {
  const lines=[];
  if (d.uncertain) lines.push("🔎 "+d.uncertain+" título(s) precisam de conferência");
  if ((p.due || p.daily) && d.available===false) {
    if (p.daily) lines.push("⚠️ Sem contas a pagar registradas para conferir");
  } else if (p.due || p.daily) {
    if (d.over) lines.push("🔴 "+d.over+" conta(s) vencida(s)");
    if (d.today) lines.push("🟡 "+d.today+" conta(s) vence(m) hoje");
    if (p.due && d.up) lines.push("📅 "+d.up+" a vencer nos próximos "+p.leadDays+" dia(s)");
    if (p.daily && !d.over && !d.today) lines.push("✅ Nenhuma conta vencida ou com vencimento hoje");
  }
  const low=p.lowBalance?b.filter(r=>Number(r.saldo)<=p.threshold):[];
  if (low.length) lines.push("🟠 "+low.length+" conta(s) com saldo baixo");
  if (!lines.length && !p.daily) return null;
  if (p.showAmounts) {
    if ((p.due||p.daily) && d.rows.length) lines.push(...d.rows.slice(0,2).map(r=>"📄 "+r.fornecedor+" · "+money(r.valor)+" · "+r.vencimento.split("-").reverse().join("/")));
    if (low.length) lines.push(...low.slice(0,3).map(r=>"🏦 "+r.conta_bancaria+" · "+money(r.saldo)));
    if (p.daily && b.length) lines.push("💰 Saldo registrado: "+money(b.reduce((sum,r)=>sum+Number(r.saldo),0)));
  }
  if (!lines.length) lines.push("Confira a posição financeira de hoje");
  return {...financialNotification(lines),url:"/financeiro/alertas"};
}
