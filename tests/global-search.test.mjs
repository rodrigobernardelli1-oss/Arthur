import test from "node:test";
import assert from "node:assert/strict";
import {scanSourcePages,searchVariants} from "../lib/global-search.js";

function fakeDb(total,{failAt=-1}={}) {
  const calls=[];
  return {calls,from(table) {
    const state={table,filters:[],offset:0};
    const q={
      select(){return q;},eq(k,v){state.filters.push([k,v]);return q;},or(v){state.search=v;return q;},
      order(){return q;},range(a,b){state.offset=a;state.end=b;return q;},abortSignal(){return q;},
      then(resolve){calls.push(state);return Promise.resolve(state.offset===failAt?{error:{},count:total}:
        {count:total,data:Array.from({length:Math.max(0,Math.min(state.end+1,total)-state.offset)},(_,i)=>({id:state.offset+i}))}).then(resolve);}
    };return q;
  }};
}

test("percorre todas as páginas de chats do usuário",async()=>{
  const db=fakeDb(1203);let count=0,complete=false;
  for await(const p of scanSourcePages(db,"historico_conversas","user-1",["produção"])) {
    if(p.type==="page")count+=p.rows.length;
    if(p.type==="complete")complete=true;
  }
  assert.equal(count,1203);assert.equal(complete,true);
  assert.equal(db.calls.length,3);
  assert.ok(db.calls.every(c=>c.filters.some(([k,v])=>k==="usuario_id"&&v==="user-1")));
});
test("falha numa página impede declarar cobertura completa",async()=>{
  const db=fakeDb(1203,{failAt:500});const events=[];
  for await(const p of scanSourcePages(db,"financeiro_lancamentos","user-1",["NF"]))events.push(p);
  assert.equal(events.at(-1).type,"error");
  assert.ok(!events.some(e=>e.type==="complete"));
});
test("termos são sanitizados e incluem formas sem acento",()=>{
  const variants=searchVariants(["produção","x%,or(foo)"]);
  assert.ok(variants.includes("producao"));
  assert.ok(variants.every(v=>/^[\p{L}\p{N}]+$/u.test(v)));
});
test("histórico privado exige usuário",async()=>{
  const db=fakeDb(1);
  const p=await scanSourcePages(db,"historico_conversas",null).next();
  assert.equal(p.value.type,"error");assert.equal(db.calls.length,0);
});
