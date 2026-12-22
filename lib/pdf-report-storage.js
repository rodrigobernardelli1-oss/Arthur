import { makeMegaSulPdf } from "./mega-sul-pdf.js";

export function reportTitle(prompt,content){
 const q=String(prompt||"").toLowerCase();
 if(/\b(?:pagamentos|pagos|pagas|baixas)\b/i.test(q))return "Pagamentos identificados";
 if(/contas\s+atrasadas|vencidas/.test(q))return "Contas atrasadas";
 if(/contas\s+a\s+pagar/.test(q))return "Contas a pagar";
 if(/contas\s+a\s+receber/.test(q))return "Contas a receber";
 if(/produ[cç][aã]o|ordens? de servi[cç]o|\bos\b/i.test(q))return "Produção e OS";
 if(/log[ií]stica|fretes?|ve[ií]culos?/i.test(q))return "Logística e Veículos";
 if(/compras|estoque/i.test(q))return "Compras e Estoque";
 if(/auditoria|balan[cç]os?/i.test(q))return "Auditoria e Balanços";
 if(/confer[eê]ncia de arte/i.test(q))return "Conferência de Artes";
 const first=String(content||"").split("\n").find(l=>/^\s*(?:#{1,6}\s|\*\*)/.test(l));
 return first?.replace(/^\s*#{1,6}\s*|\*\*/g,"").slice(0,75)||"Relatório Mega Sul";
}
export async function storePdfReport(db,user,conversationId,requestId,content,prompt){
 const title=reportTitle(prompt,content);
 const filename="MegaSul_"+title.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9]+/g,"_").replace(/_$/,"")+".pdf";
 const blob=makeMegaSulPdf(content,title);
 const path=`${user}/${conversationId}/${requestId}-relatorio.pdf`;
 const {error:uploadError}=await db.storage.from("arthur-anexos").upload(path,Buffer.from(await blob.arrayBuffer()),{contentType:"application/pdf",upsert:true});
 if(uploadError)throw new Error("Não consegui guardar o PDF para download.");
 const pdf={filename,mimeType:"application/pdf",storagePath:path,storageBucket:"arthur-anexos"};
 const {data:row,error:readError}=await db.from("arthur_mensagens").select("anexo").eq("conversa_id",conversationId).eq("request_id",requestId).eq("papel","assistant").maybeSingle();
 if(readError||!row)throw new Error("Não encontrei a resposta para anexar o PDF.");
 const previous=row.anexo && !Array.isArray(row.anexo) && typeof row.anexo==="object"?row.anexo:{};
 const {error}=await db.from("arthur_mensagens").update({anexo:{...previous,outputMode:"pdf",pdf}}).eq("conversa_id",conversationId).eq("request_id",requestId).eq("papel","assistant");
 if(error)throw new Error("Não consegui anexar o PDF ao chat.");
 return pdf;
}
