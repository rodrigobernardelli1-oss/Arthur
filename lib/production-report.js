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
export function productionListing(rows,{count=rows.length,incomplete=false}={}){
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
  const v=r.valor_aberto_numerico==null||r.valor_aberto_numerico===""?NaN:Number(r.valor_aberto_numerico);
  if(Number.isFinite(q)){units+=q;unitKnown++;}
  if(Number.isFinite(v)){value+=Math.round(v*100);valueKnown++;}
  groups.get(key).rows.push([d?fmt(d)+" · "+dayNames[d.getUTCDay()]+".":"—",r.os_normalizada,r.cliente,r.descricao,
   Number.isFinite(q)?q.toLocaleString("pt-BR"):"—",Number.isFinite(v)?money(v):"—",r.posicao]);
 }
 const lines=["👨 **Agente Arthur | 🏭 Produção e OS**","",
  "Programação por entrega prevista. A posição e os valores abaixo correspondem aos registros disponíveis.",""];
 for(const [,g] of [...groups].sort((a,b)=>a[0]-b[0])){
  lines.push("**🟡 "+g.label+"**","","| Entrega prevista | OS | Cliente | Produto | Qtd. produção | Valor aberto | Posição |",
   "| --- | --- | --- | --- | ---: | ---: | --- |",...g.rows.map(r=>"| "+r.map(escape).join(" | ")+" |"),"");
 }
 lines.push("**📊 Totais conferidos**","",
  "- Registros de OS: "+rows.length.toLocaleString("pt-BR"),
  "- Quantidade de produção informada: "+(unitKnown?units.toLocaleString("pt-BR"):"não disponível"),
  "- Valor aberto informado: "+(valueKnown?money(value/100):"não disponível"));
 if(unitKnown<rows.length||valueKnown<rows.length)lines.push("- 🔎 Há campos sem quantidade ou valor; os totais incluem somente os informados.");
 if(incomplete)lines.push("","🔎 Foram recuperados "+rows.length+" de "+count+" registros. A lista está incompleta.");
 return lines.join("\n");
}
