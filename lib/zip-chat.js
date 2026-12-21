import { unzipSync, strFromU8 } from "fflate";

// Lê apenas arquivos textuais, com limites antes de descompactar.
export async function zipToText(file){
 if(file.size>40*1024*1024)throw new Error("O ZIP pode ter até 40 MB.");
 let total=0,count=0;const skipped=[];
 const bytes=new Uint8Array(await file.arrayBuffer());
 const entries=unzipSync(bytes,{filter:entry=>{
  count++;if(count>1500)throw new Error("O ZIP contém arquivos demais.");
  if(entry.name.endsWith("/"))return false;
  if(!/\.(csv|txt|md|json|xml)$/i.test(entry.name)){skipped.push(entry.name);return false;}
  total+=entry.originalSize;
  if(total>2*1024*1024)throw new Error("Os textos do ZIP excedem 2 MB. Envie em partes.");
  return true;
 }});
 const parts=Object.entries(entries).map(([name,data])=>"### "+name+"\n"+strFromU8(data));
 if(!parts.length)throw new Error("Este ZIP não contém textos legíveis. Envie os PDFs ou imagens separadamente.");
 const text="Arquivo ZIP: "+file.name+"\n"+(skipped.length?"Arquivos não analisados: "+skipped.join(", ")+"\n":"")+"\n"+parts.join("\n\n");
 if(new TextEncoder().encode(text).length>3*1024*1024)throw new Error("O texto extraído excede o limite de 3 MB.");
 return {file:new File([text],file.name+".txt",{type:"text/plain"}),skipped};
}
