import test from "node:test";
import assert from "node:assert/strict";
import {productionListing,productionSnapshot} from "../lib/production-report.js";

test("consulta a posição documental e aplica baixas e previsões posteriores",()=>{
 const snap=productionSnapshot({fonte:"Posição de dezembro.pdf",conteudo:JSON.stringify({
  dataBase:"2026-12-21",rows:[
   {os_normalizada:"005307",cliente:"Entregue",previsao_data:"2026-12-24"},
   {os_normalizada:"005239",cliente:"JB",previsao_data:"2027-01-10",valor_os_numerico:6780,qtd_producao:1000}
  ]
 })},[
  {referencia:"005307",descricao:"Exclusão de OSs entregues da produção",status:"atualizado",atualizado_em:"2026-12-22"},
  {referencia:"005239",descricao:"OS (005239) data alterada para 05/01/2027",status:"atualizado",atualizado_em:"2026-12-23"}
 ]);
 assert.deepEqual(snap.excluded,["005307"]);
 assert.equal(snap.rows.length,1);
 const report=productionListing(snap.rows,{snapshot:snap});
 assert.match(report,/05\/01\/2027.*005239/);
 assert.match(report,/Valor base/);
 assert.doesNotMatch(report,/\| 005307 \|/);
});
