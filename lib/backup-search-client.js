export async function readBackupSearch({token,term="",date="",signal,onRecord}){
 const params=new URLSearchParams({q:term});if(date)params.set("date",date);
 const response=await fetch("/api/busca-backups?"+params,{headers:{Authorization:"Bearer "+token},signal});
 if(!response.ok)throw new Error("Não foi possível consultar os backups.");
 const reader=response.body.getReader(),decoder=new TextDecoder();let buffer="",coverage=null;
 try{
  for(;;){
   const {value,done}=await reader.read();buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});
   const lines=buffer.split("\n");buffer=lines.pop()||"";
   for(const line of lines){if(!line)continue;const item=JSON.parse(line);if(item.type==="backup_registro")onRecord(item);if(item.type==="backup_cobertura")coverage=item;}
   if(done)break;
  }
 }finally{reader.releaseLock();}
 return coverage;
}

