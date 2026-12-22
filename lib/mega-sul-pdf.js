// PDF local com fontes padrão e logotipo institucional.
import { LOGO_JPEG_HEX, LOGO_WIDTH, LOGO_HEIGHT } from "./mega-sul-logo.js";
const special={ "€":128,"…":133,"‘":145,"’":146,"“":147,"”":148,"•":149,"–":150,"—":151,"™":153 };
function hexText(s){
 return Array.from(String(s).normalize("NFC"),c=>{
  const n=special[c]??c.charCodeAt(0);
  return (n>=32&&n<=255?n:63).toString(16).padStart(2,"0");
 }).join("");
}
function plain(s){return s.replace(/\*\*([^*]+)\*\*/g,"$1").replace(/__([^_]+)__/g,"$1").replace(/`([^`]+)`/g,"$1").replace(/\[([^\]]+)\]\([^)]+\)/g,"$1").replace(/^#{1,6}\s*/,"").replace(/^[-*]\s+/,"• ");}
function wrap(s,max){
 const out=[];let line="";
 for(const word of s.split(/\s+/)){
  if(!word)continue;
  if(line&&line.length+word.length+1>max){out.push(line);line="";}
  if(word.length>max){if(line){out.push(line);line="";}for(let i=0;i<word.length;i+=max)out.push(word.slice(i,i+max));}
  else line+=(line?" ":"")+word;
 }
 if(line)out.push(line);return out;
}
export function makeMegaSulPdf(content,title="Relatório"){
 const pages=[];let ops=[],y=742;
 const text=(v,x,yy,size=11,bold=false,color="0.15 0.18 0.23")=>ops.push(`BT /${bold?"F2":"F1"} ${size} Tf ${color} rg 1 0 0 1 ${x} ${yy} Tm <${hexText(v)}> Tj ET`);
 function header(){
  const w=145,h=w*LOGO_HEIGHT/LOGO_WIDTH;
  ops.push(`q ${w} 0 0 ${h.toFixed(2)} 44 ${794-h} cm /Logo Do Q`);
  const date=new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",day:"2-digit",month:"2-digit",year:"numeric"}).format(new Date());
  text(date,485,770,10,false,"0.45 0.48 0.52");
  ops.push("0.75 0.19 0.20 RG 1 w 44 737 m 551 737 l S");
  y=710;
 }
 function finish(){text("Mega Sul  •  "+(pages.length+1),44,30,9,false,"0.45 0.48 0.52");pages.push(ops.join("\n"));ops=[];}
 function space(h){if(y-h<55){finish();header();}}
 header();
 for(const line of wrap(plain(title),48)){text(line,44,y,20,true,"0.68 0.15 0.17");y-=23;}
 y-=9;
 const lines=String(content).split(/\r?\n/);
 const cells=line=>line.trim().replace(/^\||\|$/g,"").split("|").map(v=>plain(v.trim()));
 const rect=(x,yy,w,h,color)=>ops.push(`q ${color} rg ${x} ${yy} ${w} ${h} re f Q`);
 for(let i=0;i<lines.length;i++){
  const raw=lines[i];
  if(raw.includes("|") && i+1<lines.length && /^\s*\|?[\s:|\-]+\|?\s*$/.test(lines[i+1])){
   const head=cells(raw),count=Math.min(head.length,6),width=507/count;
   const row=(values,header=false,alternate=false)=>{
    const wrapped=Array.from({length:count},(_,j)=>wrap(values[j]||"",Math.max(9,Math.floor((width-12)/5.5))));
    const height=Math.max(...wrapped.map(v=>v.length),1)*13+12;
    space(height+4);
    rect(44,y-height+5,507,height,header?"0.66 0.15 0.17":alternate?"0.96 0.94 0.94":"0.99 0.99 0.99");
    wrapped.forEach((list,j)=>list.forEach((v,k)=>text(v,50+j*width,y-9-k*13,9,header,header?"1 1 1":"0.15 0.18 0.23")));
    y-=height;
   };
   row(head,true);i+=2;let n=0;
   while(i<lines.length && lines[i].includes("|") && lines[i].trim()){row(cells(lines[i]),false,++n%2===0);i++;}
   i--;y-=10;continue;
  }
  const heading=/^\s*(?:#{1,6}\s|\*\*[^*]+\*\*\s*$)/.test(raw);
  let value=plain(raw.trim());
  if(/^\|?[\s:|-]+\|?$/.test(value))continue;
  if(value.includes("|"))value=value.replace(/^\||\|$/g,"").split("|").map(v=>v.trim()).join("  •  ");
  if(!value){y-=9;continue;}
  const size=heading?12:11;
  for(const line of wrap(value,heading?78:88)){space(16);text(line,44,y,size,heading,heading?"0.65 0.15 0.17":"0.15 0.18 0.23");y-=16;}
 }
 finish();
 const objects=[null];
 const add=v=>{objects.push(v);return objects.length-1;};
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
 pdf+=`xref\n0 ${objects.length}\n0000000000 65535 f \n`+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+
  `trailer\n<< /Size ${objects.length} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`;
 return new Blob([pdf],{type:"application/pdf"});
}
