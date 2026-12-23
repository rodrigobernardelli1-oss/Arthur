import {createHash} from "node:crypto";
import {extractText} from "unpdf";

// IDs estáveis tornam uma nova tentativa de envio idempotente.
function documentId(value) {
  const h=createHash("sha256").update(value).digest("hex").slice(0,32).split("");
  h[12]="5"; h[16]=((parseInt(h[16],16)&3)|8).toString(16);
  const s=h.join("");
  return [s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20)].join("-");
}
export async function readPdfPages(base64) {
  const bytes=new Uint8Array(Buffer.from(base64,"base64"));
  const {text}=await extractText(bytes,{mergePages:false});
  return text.map((page,i)=>({page:i+1,text:String(page||"").trim()}));
}
export function knowledgeChunks(pages) {
  const chunks=[];
  for(const {page,text} of pages) {
    let offset=0;
    while(offset<text.length) {
      let end=Math.min(offset+2600,text.length);
      if(end<text.length) {
        const split=text.lastIndexOf("\n",end);
        if(split>offset+1600)end=split;
      }
      const part=text.slice(offset,end).trim();
      if(part)chunks.push({page,text:part});
      if(end===text.length)break;
      offset=Math.max(offset+1,end-180);
    }
  }
  return chunks;
}
export async function indexAttachment(db,folder,item,pages) {
  const full=pages.map(p=>p.text).join("\n");
  // Relatórios menores ficam juntos para preservar a sequência das linhas e totais.
  const chunks=full.length<=55000 ? [{page:1,text:full}] : knowledgeChunks(pages);
  if(!chunks.length)return false;
  const hash=createHash("sha256").update(Buffer.from(item.data,"base64")).digest("hex");
  const rows=chunks.map((part,i)=>{
    const content="Página "+part.page+" · trecho "+(i+1)+"\n"+part.text;
    return {
      id:documentId(["MEGA_SUL",folder,hash,i].join(":")),
      empresa_id:"MEGA_SUL",modulo:folder,
      titulo:(item.filename.slice(0,130)+" · p. "+part.page+" · "+(i+1)).slice(0,160),
      arquivo_nome:item.filename.slice(0,200),conteudo:content,
      search_text:content.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase(),ativo:true
    };
  });
  for(let i=0;i<rows.length;i+=100) {
    const {error}=await db.from("arthur_base_conhecimento").upsert(rows.slice(i,i+100),{onConflict:"id"});
    if(error)throw new Error("Não consegui salvar o conteúdo de "+item.filename+" na base de conhecimento. O anexo original continua no chat.");
  }
  return true;
}
