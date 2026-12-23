import test from "node:test";
import assert from "node:assert/strict";
import {initScan,advanceScan,readScan} from "../lib/scan-export.js";
test("varredura percorre mais de uma página e registra fontes indisponíveis",async()=>{
 const saved=new Map(),user="11111111-1111-4111-8111-111111111111",id="22222222-2222-4222-8222-222222222222";
 const files={async upload(path,data){saved.set(path,new Blob([data]));return {error:null};},async download(path){return {data:saved.get(path)||null,error:saved.has(path)?null:Error("missing")};}};
 const db={storage:{from:()=>files},from(table){
  if(table==="arthur_chat_jobs")return {select(){return this;},eq(){return this;},async maybeSingle(){return {data:{status:"running"}};}};
  let offset=0,end=0;return {select(){return this;},eq(){return this;},order(){return this;},range(a,b){offset=a;end=b;return this;},
   async abortSignal(){const rows=table==="arthur_conversas"?Array.from({length:620},(_,i)=>({id:i,titulo:"Teste"})):[];return {data:rows.slice(offset,end+1),count:rows.length};}};
 }};
 const old=process.env.SUPABASE_SERVICE_ROLE_KEY;delete process.env.SUPABASE_SERVICE_ROLE_KEY;
 try{
  await initScan(db,user,id,"/varredura todos");
  await advanceScan({db,user,token:"test"},id,null);
  const m=await readScan(db,user,id);
  assert.equal(m.records,620);assert.equal(m.status,"partial");
  assert.equal(m.coverage.find(c=>c.fonte==="conversas").lidos,620);
  assert.ok(m.chunks>=2);assert.ok(m.issues.some(x=>x.includes("backups")));
 }finally{if(old!==undefined)process.env.SUPABASE_SERVICE_ROLE_KEY=old;}
});

