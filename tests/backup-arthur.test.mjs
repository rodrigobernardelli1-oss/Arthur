import test from "node:test";
import assert from "node:assert/strict";
import {unzipSync,strFromU8} from "fflate";
import {createBackup,dayAt,validDay,previousDay} from "../lib/backup-arthur.js";

test("datas de Brasília e virada do dia",()=>{
 assert.equal(dayAt(new Date("2026-12-23T02:59:00Z")),"2026-12-22");
 assert.equal(dayAt(new Date("2026-12-23T03:00:00Z")),"2026-12-23");
 assert.equal(previousDay("2027-01-01"),"2026-12-31");
 assert.equal(validDay("2026-02-30"),false);
});
test("ZIP inclui as duas mensagens, PDF e manifesto",async()=>{
 const saved=new Map(),oldFetch=globalThis.fetch;
 process.env.SUPABASE_URL="https://example.supabase.co";
 process.env.SUPABASE_SERVICE_ROLE_KEY="test-key";
 globalThis.fetch=async(url,opts)=>{
  const path=String(url);
  if(opts?.method==="GET"&&path.includes("user1/old/relatorio.pdf"))return new Response("%PDF-salvo");
  if(opts?.method==="POST"&&path.includes("/storage/v1/object/")){
   saved.set(path,opts.body);
   return Response.json({Key:path,Id:"test"});
  }
  return Response.json({}, {status:404});
 };
 const records={
  arthur_backup_auditoria:[{fonte:"historico_conversas",operacao:"UPDATE",ocorrido_em:"2026-12-22T13:00:00Z",depois:{anexo:{pdf:{filename:"relatorio.pdf",storagePath:"user1/old/relatorio.pdf",storageBucket:"arthur-anexos"}}}}],
  arthur_conversas:[{id:"c1",titulo:"Financeiro",pasta:"Financeiro"}],
  arthur_mensagens:[
   {id:1,conversa_id:"c1",papel:"user",conteudo:"Olá",criado_em:"2026-12-22T12:00:00Z"},
   {id:2,conversa_id:"c1",papel:"assistant",conteudo:"Bom dia",criado_em:"2026-12-22T12:01:00Z"}
  ]
 };
 const db={from(table){
  const q={single(){return Promise.resolve({data:{auditoria_iniciada_em:"2026-01-01T12:00:00Z"},error:null})},select(){return q},eq(){return q},gte(){return q},lt(){return q},or(){return q},order(){return q},range(){return q},abortSignal(){return q},
   then(resolve){const data=records[table]||[];return Promise.resolve({data,count:data.length,error:null}).then(resolve)}};
  return q;
 }};
 try{
  const result=await createBackup(db,"user1","2026-12-22","chats",false,db);
  assert.equal(result.completo,true);
  const body=[...saved.entries()].find(([k])=>k.endsWith(".zip"))[1];
  const files=unzipSync(new Uint8Array(body));
  assert.match(strFromU8(files["Backup.md"]),/Olá/);
  assert.match(strFromU8(files["Backup.txt"]),/Bom dia/);
  assert.equal(strFromU8(files["Backup.pdf"]).slice(0,4),"%PDF");
  assert.equal(JSON.parse(strFromU8(files["manifesto.json"])).tipo,"chats");
  assert.equal(strFromU8(files["anexos/0001-relatorio.pdf"]),"%PDF-salvo");
 }finally{globalThis.fetch=oldFetch;}
});
