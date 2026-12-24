import test from "node:test";
import assert from "node:assert/strict";
import { requestProfile, packEvidence, historicalEvidence, validateAnswerDates } from "../lib/answer-evidence.js";

test("financial reports do not confuse Portuguese articles with OS",()=>{
  assert.deepEqual(requestProfile("Relatório de todas as contas a pagar hoje","💲 Financeiro").domains,["financeiro"]);
});
test("follow-up uses the prior topic",()=>{
  const profile=requestProfile("E o mais recente?","🏭 Produção e OS",[{role:"user",content:"Relatório da produção"}]);
  assert.equal(profile.comprehensive,true);
  assert.deepEqual(profile.domains,["producao"]);
});
test("an atelier payment question stays financial",()=>{
  assert.deepEqual(requestProfile("Valor do Atelier da Fabiana","💲 Financeiro").domains,["financeiro"]);
});
test("evidence preserves entire rows and marks incomplete coverage",()=>{
  const out=packEvidence([{source:"Contas",count:4,rows:[{valor:10},{valor:20}]}]);
  assert.equal(out.sections[0].incomplete,true);
  assert.equal(out.sections[0].rows.length,2);
});
test("historical excerpts retain surrounding context for distant matches",()=>{
  const content=("linha sem interesse\n").repeat(1000)+"Atelier Fabiana\nValor R$ 1.200,00\nVencimento 20/12/2026";
  const out=historicalEvidence([{titulo:"Relatório",conteudo:content}],24000,["fabiana"]);
  assert.match(out[0].content,/1.200,00/);
});

test("future production forecasts cannot be marked overdue",()=>{
  assert.match(validateAnswerDates("| OS 12345 | 28/12/2026 | 🔴 Previsão vencida |","2026-12-21"),/Previsão futura/);
  assert.match(validateAnswerDates("| OS 12345 | 18/12/2026 | 🔴 Previsão vencida |","2026-12-21"),/Previsão vencida/);
});

test("o artigo das não direciona a lista de produção para o Financeiro",()=>{
 assert.deepEqual(requestProfile("Me passe a lista completa das OS em produção.","🏭 Produção e OS").domains,["producao"]);
 assert.deepEqual(requestProfile("Qual o valor da guia DAS?").domains,["financeiro"]);
});
