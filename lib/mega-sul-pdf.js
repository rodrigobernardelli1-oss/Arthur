import {formatAnswerPresentation} from "./answer-presentation.js";
import { LOGO_JPEG_HEX, LOGO_WIDTH, LOGO_HEIGHT } from "./mega-sul-logo.js";

const red="0.66 0.13 0.15", ink="0.16 0.16 0.17", muted="0.40 0.38 0.38", pale="0.96 0.92 0.92", stripe="0.96 0.95 0.95";
const normalize=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const plain=s=>String(s||"").replace(/\*\*([^*]+)\*\*/g,"$1").replace(/__([^_]+)__/g,"$1").replace(/`([^`]+)`/g,"$1").replace(/\[([^\]]+)\]\([^)]+\)/g,"$1").replace(/^#{1,6}\s*/,"").replace(/[\u{1F000}-\u{1FAFF}\uFE0F]/gu,"").trim();
const special={"€":128,"…":133,"‘":145,"’":146,"“":147,"”":148,"•":149,"–":150,"—":151,"™":153};
function hex(s){return Array.from(String(s).normalize("NFC"),c=>{const n=special[c]??c.charCodeAt(0);return (n>=32&&n<=255?n:63).toString(16).padStart(2,"0");}).join("");}
function measure(s,size){return Array.from(s).reduce((n,c)=>n+(/[ilI.,:;!'| ]/.test(c)?0.29:/[MW@%]/.test(c)?0.88:/[A-Z0-9]/.test(c)?0.61:0.53),0)*size;}
function wrap(s,width,size){
 const out=[];let line="";
 for(const word of String(s).split(/\s+/).filter(Boolean)){
  if(line && measure(line+" "+word,size)>width){out.push(line);line="";}
  let part=word;
  while(measure(part,size)>width && part.length>1){
   let n=1;while(n<part.length && measure(part.slice(0,n+1),size)<=width)n++;
   if(line){out.push(line);line="";}out.push(part.slice(0,n));part=part.slice(n);
  }
  if(part)line+=(line?" ":"")+part;
 }
 if(line)out.push(line);return out.length?out:[""];
}
const cells=s=>s.trim().replace(/^\||\|$/g,"").split("|").map(plain);
const isDivider=s=>/^\s*\|?[\s:|\-]+\|?\s*$/.test(s)&&s.includes("-");
function brl(s){const m=String(s).match(/(?:R\$\s*)?(-?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d+,\d{2})(?!\d)/);return m?Math.round(Number(m[1].replace(/\./g,"").replace(",","."))*100):null;}
const money=n=>(n/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
function dateOf(s){
 const m=String(s).match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
 if(!m)return null;const d=new Date(Date.UTC(+m[3],+m[2]-1,+m[1]));
 return d.getUTCDate()===+m[1]&&d.getUTCMonth()===+m[2]-1?d:null;
}
function week(d){
 const a=new Date(d);a.setUTCDate(a.getUTCDate()-(a.getUTCDay()+1)%7);
 const b=new Date(a);b.setUTCDate(b.getUTCDate()+6);
 const f=x=>String(x.getUTCDate()).padStart(2,"0")+"/"+String(x.getUTCMonth()+1).padStart(2,"0");
 return {key:a.getTime(),label:"Semana de "+f(a)+" a "+f(b)+"/"+b.getUTCFullYear()};
}
function pdfBytes(pages){
 const objects=[null],add=v=>(objects.push(v),objects.length-1);
 const catalog=add(""),tree=add("");
 const regular=add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
 const bold=add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
 const image=add(`<< /Type /XObject /Subtype /Image /Width ${LOGO_WIDTH} /Height ${LOGO_HEIGHT} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${LOGO_JPEG_HEX.length+1} >>\nstream\n${LOGO_JPEG_HEX}>\nendstream`);
 const ids=pages.map(stream=>{
  const data=add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  return add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${regular} 0 R /F2 ${bold} 0 R >> /XObject << /Logo ${image} 0 R >> >> /Contents ${data} 0 R >>`);
 });
 objects[catalog]=`<< /Type /Catalog /Pages ${tree} 0 R >>`;
 objects[tree]=`<< /Type /Pages /Count ${ids.length} /Kids [${ids.map(i=>i+" 0 R").join(" ")}] >>`;
 let pdf="%PDF-1.4\n",offsets=[0];
 for(let i=1;i<objects.length;i++){offsets.push(pdf.length);pdf+=`${i} 0 obj\n${objects[i]}\nendobj\n`;}
 const xref=pdf.length;
 return pdf+`xref\n0 ${objects.length}\n0000000000 65535 f \n`+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+`trailer\n<< /Size ${objects.length} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`;
}

export function makeMegaSulPdf(content,title="Relatório Mega Sul"){
 const lines=formatAnswerPresentation(String(content)).split(/\r?\n/),blocks=[];
 const context=normalize(title+" "+String(content).slice(0,450));
 const area=/producao|ordens de servico|\bos\b/.test(context)?"PRODUÇÃO E OS":/logistica|veiculos|frete/.test(context)?"LOGÍSTICA":/compras|estoque/.test(context)?"COMPRAS":/auditoria|balanco/.test(context)?"AUDITORIA":/arte|parecer/.test(context)?"CONFERÊNCIA DE ARTES":/financeiro|contas|pagamentos|recebimentos/.test(context)?"FINANCEIRO":"RELATÓRIO";
 for(let i=0;i<lines.length;i++){
  if(lines[i].includes("|") && i+1<lines.length && isDivider(lines[i+1])){
   const head=cells(lines[i]),rows=[];i+=2;
   while(i<lines.length && lines[i].includes("|") && lines[i].trim()){rows.push(cells(lines[i]));i++;}
   i--;blocks.push({type:"table",head,rows});
  }else blocks.push({type:"line",raw:lines[i]});
 }
 const pages=[];let ops=[],y=710;
 const text=(v,x,yy,size=10,bold=false,color=ink)=>ops.push(`BT /${bold?"F2":"F1"} ${size} Tf ${color} rg 1 0 0 1 ${x.toFixed(2)} ${yy.toFixed(2)} Tm <${hex(v)}> Tj ET`);
 const rect=(x,yy,w,h,c)=>ops.push(`q ${c} rg ${x} ${yy} ${w} ${h} re f Q`);
 const line=(yy)=>ops.push(`0.82 0.79 0.79 RG 0.6 w 44 ${yy} m 551 ${yy} l S`);
 const date=new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",day:"2-digit",month:"long",year:"numeric"}).format(new Date()).toUpperCase();
 function header(){
  const w=178,h=w*LOGO_HEIGHT/LOGO_WIDTH;
  ops.push(`q ${w} 0 0 ${h.toFixed(2)} 44 ${(799-h).toFixed(2)} cm /Logo Do Q`);
  const label=area+" / "+date;
  text(label,551-measure(label,8),768,8,true,muted);line(738);y=710;
 }
 function finish(){pages.push(ops.join("\n"));ops=[];}
 function space(h){if(y-h<62){finish();header();}}
 header();
 for(const l of wrap(plain(title),500,23)){text(l,44,y,23,true,red);y-=27;}
 text("Gráfica Mega Sul · "+area,44,y,10,false,muted);y-=26;
 const financial=/contas a pagar|contas atrasadas|financeiro/i.test(normalize(title));
 const tableInfo=b=>{
  const h=b.head.map(normalize);
  const date=h.findIndex(v=>/vencimento|^data/.test(v)),value=h.findIndex(v=>/valor|montante/.test(v));
  const status=h.findIndex(v=>/situacao|status|estado/.test(v));
  const desc=h.findIndex(v=>/fornecedor|favorecido|conta|descricao|documento/.test(v));
  return {date,value,status,desc};
 };
 const financialTables=financial?blocks.filter(b=>b.type==="table" && Object.values(tableInfo(b)).every(n=>n>=0) && b.rows.length):[];
 if(financialTables.length){
  let open=0,reneg=0,known=0;
  const seen=new Set();
  for(const table of financialTables){
   const ix=tableInfo(table);
   for(const r of table.rows){
    const st=normalize(r[ix.status]),v=brl(r[ix.value]);
    const key=[r[ix.date],r[ix.desc],v,r.filter((_,i)=>i!==ix.status).join("|")].map(normalize).join("|");
    if(seen.has(key)||v===null||/total|subtotal/.test(normalize(r.join(" "))))continue;
    seen.add(key);
    if(/^(?:pago|paga|quitado|baixado|liquidado)\b|\b(?:pago|quitado|baixado|liquidado) em\b/.test(st))continue;
    if(/renegoci|reprogram|protesto/.test(st)){reneg+=v;known++;}
    else if(/aberto|pendente|vencer|atrasad|vencid|programad|a pagar|apagar/.test(st)){open+=v;known++;}
   }
  }
  if(known){
   space(59);
   const cards=[["EM ABERTO",open],["EM RENEGOCIAÇÃO",reneg],["TOTAL IDENTIFICADO",open+reneg]];
   cards.forEach(([label,v],i)=>{const x=44+i*171;rect(x,y-43,165,48,pale);text(label,x+9,y-9,8,true,red);text(money(v),x+9,y-29,14,true,ink);});y-=65;
  }
 }
 function drawTable(head,rows,widths,section){
  const starts=[44];for(let i=1;i<widths.length;i++)starts.push(starts[i-1]+widths[i-1]);
  const drawRow=(r,header=false,alternate=false)=>{
   const size=header?8.5:9.5;
   const wrapped=widths.map((w,i)=>wrap(r[i]||"",w-12,size));
   const height=Math.max(...wrapped.map(v=>v.length))*12+9;
   if(y-height<62){finish();headerPage();if(section)bar(section);if(!header)drawRow(head,true);}
   if(header||alternate)rect(44,y-height+3,507,height,header?"0.98 0.97 0.97":stripe);
   wrapped.forEach((arr,i)=>arr.forEach((v,k)=>{
    const right=i===widths.length-1 && /valor|total|montante/i.test(normalize(head[i]));
    const x=right?starts[i]+widths[i]-6-measure(v,size):starts[i]+6;
    text(v,x,y-8-k*12,size,header||right,header?muted:ink);
   }));y-=height;
  };
  drawRow(head,true);rows.forEach((r,i)=>drawRow(r,false,i%2===0));line(y+2);y-=14;
 }
 function headerPage(){header();}
 function bar(label){
  space(26);rect(44,y-16,507,21,red);text(label,52,y-9,10,true,"1 1 1");y-=25;
 }
 for(const b of blocks){
  if(b.type==="line"){
   const raw=b.raw.trim(),v=plain(raw);
   // A seção de títulos em aberto começa em página própria.
   if(/^\*\*Contas em aberto\*\*$/i.test(raw) && y<700){finish();header();text("Continuação",44,y,10,false,muted);y-=22;}
   if(!v){y-=6;continue;}
   if(/^[-*_]{3,}$/.test(v))continue;
   const weekly=/^(?:\*\*)?(?:🟡\s*)?Semana de /i.test(raw);
   if(weekly){bar(v);continue;}
   const heading=/^#{1,6}\s|^\*\*[^*]+\*\*\s*$/.test(raw);
   const value=v.replace(/^[-*]\s+/,"• ");
   space(heading?30:15);
   for(const l of wrap(value,503,heading?13:10.5)){space(16);text(l,44,y,heading?13:10.5,heading,heading?red:ink);y-=heading?18:15;}
   if(heading)y-=3;
  }else{
   const ix=tableInfo(b);
   if(financialTables.includes(b) && b.head.length<=6){
    const indices=[ix.date,ix.desc,ix.status,ix.value];
    const head=["Data","Fornecedor ou conta","Situação","Valor"];
    const groups=new Map(),other=[];
    for(const r of b.rows){
     const d=dateOf(r[ix.date]);const row=indices.map(i=>r[i]||"");
     if(!d){other.push(row);continue;}
     const w=week(d);if(!groups.has(w.key))groups.set(w.key,{...w,rows:[]});
     const day=["dom.","seg.","ter.","qua.","qui.","sex.","sáb."][d.getUTCDay()];
     row[0]=row[0].slice(0,5)+" · "+day;groups.get(w.key).rows.push(row);
    }
    for(const g of [...groups.values()].sort((a,b)=>a.key-b.key)){
     bar(g.label);drawTable(head,g.rows,[88,214,125,80],g.label);
    }
    if(other.length)drawTable(head,other,[88,214,125,80]);
   }else{
    const count=b.head.length;
    if(!count)continue;
    const h=b.head.map(normalize);
    if(count===7&&h[1]==="os"&&h[2]==="cliente"){
     drawTable(["Entrega","OS","Cliente / Produto","Qtd. / Valor","Posição"],b.rows.map(r=>[
       r[0],r[1],[r[2],r[3]].filter(Boolean).join(" · "),[r[4],r[5]].filter(Boolean).join(" · "),r[6]
     ]),[84,56,147,112,108]);
     continue;
    }
    if(count>5){
     // Tabelas largas viram fichas para manter todas as colunas legíveis na impressão.
     for(let n=0;n<b.rows.length;n++){
      space(30);bar("Registro "+(n+1));
      b.head.forEach((h,i)=>{
       const value=plain(h)+": "+plain(b.rows[n][i]||"—");
       for(const l of wrap(value,490,10)){space(15);text(l,50,y,10,false,ink);y-=14;}
      });y-=5;
     }
     continue;
    }
    let weights=b.head.map(h=>/descricao|fornecedor|observacao|criterio|informacao/.test(normalize(h))?2:1);
    const sum=weights.reduce((a,c)=>a+c,0),widths=weights.map(w=>Math.round(507*w/sum));
    widths[count-1]+=507-widths.reduce((a,c)=>a+c,0);
    drawTable(b.head,b.rows,widths);
   }
  }
 }
 finish();
 const streams=pages.map((p,i)=>{
  ops=[];line(43);text("MEGA SUL / "+area,44,28,8,true,muted);
  const n=(i+1)+" / "+pages.length;text(n,551-measure(n,8),28,8,false,muted);
  return p+"\n"+ops.join("\n");
 });
 return new Blob([pdfBytes(streams)],{type:"application/pdf"});
}
