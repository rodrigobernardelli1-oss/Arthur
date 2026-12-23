import test from "node:test";
import assert from "node:assert/strict";
import {formatElapsed,elapsedSeconds} from "../lib/chat-tempos.js";
import {isSimpleGreeting} from "../lib/fast-chat.js";
test("contador mostra minutos e segundos sem arredondar",()=>{
 for(const [seconds,label] of [[0,"0s"],[59,"59s"],[60,"1m 0s"],[61,"1m 1s"],[555,"9m 15s"]])
  assert.equal(formatElapsed(seconds),label);
 assert.equal(elapsedSeconds("inválido"),null);
});
test("saudação rápida não captura pedidos de dados",()=>{
 assert.equal(isSimpleGreeting("Oi!"),true);
 assert.equal(isSimpleGreeting("Bom dia"),true);
 assert.equal(isSimpleGreeting("Oi, quanto devo?"),false);
 assert.equal(isSimpleGreeting("/varredura oi"),false);
});

