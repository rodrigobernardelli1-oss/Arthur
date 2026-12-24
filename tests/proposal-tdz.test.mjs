import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const route = await readFile(new URL("../app/api/agente/route.js", import.meta.url), "utf8");
const start = '} else if (call.name === "propor_acao") {';
const end = '\n        } else {\n          toolResult = { error: "Ferramenta não disponível." };';
const from = route.indexOf(start);
const to = route.indexOf(end, from);
assert.ok(from >= 0 && to > from, "Bloco de propostas não encontrado");
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
// Exercita o mesmo bloco usado pela rota, sem chamar serviços ou gravar dados.
const propose = new AsyncFunction("args", "message", "attachments", "reportedPaymentIntent",
  "reportedPaymentDate", "todaySaoPaulo", "normalizeAction", "explicitActionRequest",
  "affirmative", "stageAction", "supabase", "slash",
  "let toolResult;\n" + route.slice(from + start.length, to) + "\nreturn toolResult;");

function run(args, message, paid) {
  return propose(args, message, [], () => paid, () => "2026-12-22",
    () => "2026-12-23", s => s.toLowerCase(), () => false, false,
    async (action, data, authorized) => ({ action, data, authorized }),
    { from: () => ({ select() { return this; }, eq() { return this; },
      async maybeSingle() { return { data: { descricao: "Mycaty", valor: 123,
        status: "aberto", atualizado_em: "v1" }, error: null }; } }) }, {command:""});
}

test("proposta de baixa com pagamento informado não acessa variável antes de inicializar", async () => {
  const result = await run({ acao: "baixar_financeiro", registro_id: "1", valor: 123 },
    "pago ontem Mycaty", true);
  assert.equal(result.action, "baixar_financeiro");
  assert.equal(result.data.data, "2026-12-22");
  assert.equal(result.data.banco, "Não informado");
  assert.equal(result.authorized, undefined);
});

test("proposta sem relato de pagamento não cria baixa documentada", async () => {
  const result = await run({ acao: "criar_financeiro", tipo: "conta_pagar",
    descricao: "Mycaty", valor: 123 }, "registrar conta", false);
  assert.equal(result.action, "criar_financeiro");
  assert.equal(result.data.baixa_documentada, undefined);
  assert.equal(result.authorized, undefined);
});
