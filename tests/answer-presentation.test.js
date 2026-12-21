import test from "node:test";
import assert from "node:assert/strict";
import { formatAnswerPresentation, formatGroupedFinancialLine, reconcileFinancialTables } from "../lib/answer-presentation.js";
import { financialEvidence } from "../lib/answer-evidence.js";
import { knowledgeTerms, formatKnowledgeAnswer } from "../lib/knowledge-retrieval.js";

test("organiza ateliês e mantém observações e total informado", () => {
  const result = formatGroupedFinancialLine("12/11 · Ateliês · Alfa 1.000,00 (original 1.500,00 · baixa 500,00) · Beta 200,00 · R$ 1.200,00");
  assert.match(result, /\| Alfa \| R\$ 1\.000,00 \| original 1\.500,00 · baixa 500,00 \|/);
  assert.match(result, /\| Beta \| R\$ 200,00 \|/);
  assert.match(result, /Total da referência.*1\.200,00/);
});
test("remove somente aviso genérico e preserva pendência específica", () => {
  const result = formatAnswerPresentation("Esses dados são históricos quando não há confirmação mais recente.\nA baixa de Alfa ainda precisa de confirmação.");
  assert.equal(result, "A baixa de Alfa ainda precisa de confirmação.");
});
test("busca termos de ateliês e correções em fontes completas", () => {
  assert.ok(knowledgeTerms("Quais os ateliês de novembro?").includes("ateliês"));
  const result = financialEvidence([
    {titulo:"Posição",document_date:"2026-11-12",conteudo:"Ateliês\nAlfa 1.000,00"},
    {titulo:"Correção",document_date:"2026-12-12",conteudo:"Alfa · baixa parcial 500,00 em 10/12"}
  ], ["Alfa"]);
  assert.equal(result[0].title, "Correção");
  assert.match(result[0].content, /500,00/);
});
test("resposta de contingência não repete aviso genérico", () => {
  const answer = formatKnowledgeAnswer([{conteudo:"Alfa 1.000,00 em aberto",document_date:"2026-11-12"}], ["Alfa"]);
  assert.match(answer, /1.000,00/);
  assert.doesNotMatch(answer, /Esses dados são históricos/);
});

test("corrige totais aritméticos declarados e menções ao total", () => {
  const input = "| Nome | Valor | Saldo |\n| --- | ---: | ---: |\n| Alfa | R$ 100,00 | R$ 60,00 |\n| Beta | R$ 200,00 | R$ 80,00 |\n| Total | R$ 300,00 | R$ 130,00 |\n\nSaldo total R$ 130,00.";
  const output = reconcileFinancialTables(input);
  assert.match(output, /Total \| R\$ 300,00 \| R\$ 140,00/);
  assert.match(output, /Saldo total R\$ 140,00/);
});
