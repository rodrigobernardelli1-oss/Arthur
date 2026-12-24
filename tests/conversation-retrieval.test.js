import test from "node:test";
import assert from "node:assert/strict";
import { conversationTerms, retrieveConversationHistory, formatConversationAnswer, rankConversationMessage, findNamedValues } from "../lib/conversation-retrieval.js";

function mockDb(tables) {
  return {from(table) {
    let rows=[...(tables[table]||[])], cap=Infinity, offset=0;
    const q={
      select(){return q;},
      eq(k,v){rows=rows.filter(r=>r[k]===v); return q;},
      in(k,vs){rows=rows.filter(r=>vs.includes(r[k])); return q;},
      or(expr){const terms=[...expr.matchAll(/%([^%]+)%/g)].map(m=>m[1].toLowerCase()); rows=rows.filter(r=>terms.some(t=>String(r.conteudo).toLowerCase().includes(t))); return q;},
      order(k,{ascending}){rows.sort((a,b)=>String(a[k]).localeCompare(String(b[k]))*(ascending?1:-1)); return q;},
      limit(n){cap=n;return q;},
      range(start,end){offset=start;cap=end-start+1;return q;},
      abortSignal(){return q;},
      then(resolve){return Promise.resolve({data:rows.slice(offset,offset+cap),count:rows.length,error:null}).then(resolve);}
    };
    return q;
  }};
}
test("busca específica não herda assunto anterior",()=>{
  assert.deepEqual(conversationTerms("Valor Atelier da Aurora",[{role:"user",content:"Frete Lisboa"}]),["aurora"]);
});
test("recupera perguntas e respostas de outras pastas sem cruzar usuários",async()=>{
  const db=mockDb({
    arthur_mensagens:[
      {id:"1",usuario_id:"u",conversa_id:"c",request_id:"r",papel:"user",conteudo:"Atelier Aurora vence 26/11/2026",criado_em:"2026-11-20"},
      {id:"2",usuario_id:"u",conversa_id:"c",request_id:"r",papel:"assistant",conteudo:"Aurora · R$ 1.234,56 em aberto",criado_em:"2026-11-20"},
      {id:"3",usuario_id:"other",conversa_id:"x",request_id:"z",papel:"user",conteudo:"Aurora R$ 9.999,99",criado_em:"2026-12-01"}
    ],
    arthur_conversas:[{id:"c",usuario_id:"u",titulo:"Produção",pasta:"Produção"},{id:"x",usuario_id:"other",titulo:"Outro",pasta:"Financeiro"}]
  });
  const result=await retrieveConversationHistory(db,"u","Valor Atelier da Aurora");
  assert.equal(result.rows.length,2);
  assert.match(result.excerpts,/R\$ 1.234,56/);
  assert.doesNotMatch(result.excerpts,/9.999,99/);
  assert.match(formatConversationAnswer(result.rows,result.terms),/1.234,56/);
});
test("prioriza nome completo sobre prefixo",()=>{
  assert.ok(rankConversationMessage({conteudo:"Aurora"},["aurora"]).score>rankConversationMessage({conteudo:"Aurore"},["aurora"]).score);
});
test("sem identidade não consulta histórico",async()=>{
  const result=await retrieveConversationHistory(null,null,"Valor Atelier da Aurora");
  assert.equal(result.rows.length,0);
});


test("extrai apenas valores associados ao nome e preserva referências distintas",()=>{
  const rows=[{conteudo:"26/11 · Ateliê Aurora R$ 1.952,45 · Ateliê Beta R$ 2.000,00"},
    {conteudo:"Ateliê Aurora Silva 🔴 Em atraso R$ 1.952,45"},
    {conteudo:"Aurora R$ 1.202,67"}];
  const values=findNamedValues(rows,["aurora"]).map(x=>x.value);
  assert.deepEqual(new Set(values),new Set(["1.952,45","1.202,67"]));
});
