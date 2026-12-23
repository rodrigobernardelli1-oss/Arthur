import test from "node:test";
import assert from "node:assert/strict";
import {parseSlash,scanTerms,matchesScan,COMMANDS} from "../lib/slash-commands.js";
test("comandos conhecidos e texto preservado",()=>{
 assert.equal(parseSlash("/VARREDURA relatório de Fabiana").command,"varredura");
 assert.equal(parseSlash("/VARREDURA relatório de Fabiana").request,"relatório de Fabiana");
 assert.equal(parseSlash("https://exemplo.com").command,"");
 assert.equal(parseSlash("/desconhecido texto").command,"");
 assert.equal(new Set(COMMANDS.map(c=>c.name)).size,COMMANDS.length);
});
test("busca normaliza nomes e datas",()=>{
 assert.deepEqual(scanTerms("relatório completo de contas pagas da Fabiana"),["fabiana"]);
 assert.equal(matchesScan({fornecedor:"Gráfica",data:"2026-12-19"},["grafica"]),true);
 assert.equal(matchesScan({data:"2026-12-19"},["dezembro"]),true);
 assert.equal(matchesScan({status:"Em aberto"},[],"contas pagas"),false);
 assert.equal(matchesScan({status:"Pago parcialmente"},[],"contas pagas"),true);
 assert.equal(matchesScan({status:"Em aberto"},[],"contas em aberto"),true);
 assert.equal(matchesScan({status:"Pago"},[],"contas em aberto"),false);
});

