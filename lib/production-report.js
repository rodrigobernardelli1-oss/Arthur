const escape=v=>String(v??"—").replace(/\|/g,"\\|").replace(/[\r\n]+/g," ").trim()||"—";
const money=n=>Number(n).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const dayNames=["dom","seg","ter","qua","qui","sex","sáb"];
function date(v){
 const s=String(v||""),iso=s.match(/^(\d{4})-(\d{2})-(\d{2})/),br=s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
 if(!iso&&!br)return null;
 const [y,m,d]=iso?[+iso[1],+iso[2],+iso[3]]:[+br[3],+br[2],+br[1]];
 const result=new Date(Date.UTC(y,m-1,d));
 return result.getUTCFullYear()===y&&result.getUTCMonth()===m-1&&result.getUTCDate()===d?result:null;
}
function fmt(d){return String(d.getUTCDate()).padStart(2,"0")+"/"+String(d.getUTCMonth()+1).padStart(2,"0")+"/"+d.getUTCFullYear();}
export function productionListing(rows,{count=rows.length,incomplete=false,snapshot=null}={}){
 const amountKey=snapshot?"valor_os_numerico":"valor_aberto_numerico";
 const amountLabel=snapshot?"Valor base":"Valor aberto";
 const groups=new Map();let units=0,value=0,unitKnown=0,valueKnown=0;
 for(const r of rows){
  const d=date(r.previsao_data)||date(r.previsao);
  let key=Infinity,label="Sem previsão identificada";
  if(d){
   const a=new Date(d);a.setUTCDate(a.getUTCDate()-(a.getUTCDay()+1)%7);
   key=a.getTime();label="Semana de "+fmt(a)+" (sáb) a "+fmt(new Date(key+6*86400000))+" (sex)";
  }
  if(!groups.has(key))groups.set(key,{label,rows:[]});
  const q=r.qtd_producao==null||r.qtd_producao===""?NaN:Number(r.qtd_producao);
  const v=r[amountKey]==null||r[amountKey]===""?NaN:Number(r[amountKey]);
  if(Number.isFinite(q)){units+=q;unitKnown++;}
  if(Number.isFinite(v)){value+=Math.round(v*100);valueKnown++;}
  groups.get(key).rows.push([d?fmt(d)+" · "+dayNames[d.getUTCDay()]+".":"—",r.os_normalizada,r.cliente,r.descricao,
   Number.isFinite(q)?q.toLocaleString("pt-BR"):"—",Number.isFinite(v)?money(v):"—",r.posicao]);
 }
 const lines=["👨 **Agente Arthur | 🏭 Produção e OS**","",
  snapshot?"Posição de "+fmt(date(snapshot.dataBase))+" · "+escape(snapshot.source)+" · baixas operacionais confirmadas aplicadas.":
   "Exportação histórica de 21/10/2026. Consulte os registros operacionais e a Memória para a posição mais recente.",""];
 for(const [,g] of [...groups].sort((a,b)=>a[0]-b[0])){
  lines.push("**🟡 "+g.label+"**","","| Entrega prevista | OS | Cliente | Produto | Qtd. produção | "+amountLabel+" | Posição |",
   "| --- | --- | --- | --- | ---: | ---: | --- |",...g.rows.map(r=>"| "+r.map(escape).join(" | ")+" |"),"");
 }
 lines.push("**📊 Totais conferidos**","",
  "- Registros de OS: "+rows.length.toLocaleString("pt-BR"),
  "- Quantidade de produção informada: "+(unitKnown?units.toLocaleString("pt-BR"):"não disponível"),
  "- "+amountLabel+" informado: "+(valueKnown?money(value/100):"não disponível"));
 if(unitKnown<rows.length||valueKnown<rows.length)lines.push("- 🔎 Há campos sem quantidade ou valor; os totais incluem somente os informados.");
 if(snapshot?.excluded.length)lines.push("","✅ Baixas operacionais aplicadas · "+snapshot.excluded.join(", "));
 for(const note of snapshot?.notes||[])lines.push("","• "+escape(note));
 if(incomplete)lines.push("","🔎 Foram recuperados "+rows.length+" de "+count+" registros. A lista está incompleta.");
 return lines.join("\n");
}

export function productionSnapshot(record,updates){
 if(!record)return null;
 let saved;
 try{saved=JSON.parse(record.conteudo);}catch{return null;}
 if(!date(saved?.dataBase)||!Array.isArray(saved.rows)||!saved.rows.length)return null;
 const excluded=new Set();
 const rescheduled=new Map();
 for(const update of updates||[]){
  if(update.status!=="atualizado"||String(update.atualizado_em||"").slice(0,10)<saved.dataBase)continue;
  const detail=String(update.descricao||"");
  if(/^Exclusão de OSs entregues da produção/i.test(detail)){
   for(const id of String(update.referencia||"").match(/\b\d{6}\b/g)||[])excluded.add(id);
  }else{
   const reschedule=detail.match(/\((\d{6})\) data alterada para (\d{2}\/\d{2}\/\d{4})/i);
   if(reschedule&&date(reschedule[2]))rescheduled.set(reschedule[1],{date:reschedule[2],at:update.atualizado_em});
  }
 }
 const rows=saved.rows.filter(row=>!excluded.has(row.os_normalizada)).map(row=>{
  const move=rescheduled.get(row.os_normalizada);
  return {...row,previsao_data:move?.date||row.previsao_data,posicao:move?"Previsão atualizada no registro operacional":"Posição documental"};
 });
 return {rows,dataBase:saved.dataBase,source:record.fonte,excluded:[...excluded],notes:Array.isArray(saved.notes)?saved.notes:[]};
}
