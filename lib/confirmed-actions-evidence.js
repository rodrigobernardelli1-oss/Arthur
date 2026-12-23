// Recupera confirmações persistidas do usuário para consultas entre pastas.
export async function confirmedActionEvidence(db,userId,terms=[]){
 const words=[...new Set(terms.map(t=>String(t).toLowerCase()).filter(t=>/^[a-z0-9]{3,30}$/.test(t)))].slice(0,5);
 if(!words.length)return {rows:[],complete:true};
 const fields=["descricao","favorecido","documento","referencia","detalhes"];
 const filter=words.flatMap(t=>fields.map(f=>"dados->>"+f+".ilike.%"+t+"%")).join(",");
 try{
  const {data,error,count}=await db.from("arthur_acoes_pendentes")
   .select("id,acao,dados,resultado",{count:"exact"}).eq("usuario_id",userId)
   .eq("status","confirmada").or(filter).order("id",{ascending:false}).limit(200)
   .abortSignal(AbortSignal.timeout(6000));
  return {rows:data||[],complete:!error && count!==null && count<=(data||[]).length};
 }catch{return {rows:[],complete:false};}
}
