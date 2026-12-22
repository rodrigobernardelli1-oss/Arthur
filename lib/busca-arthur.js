export const BUSCA_PASTA="🔎 Buscar";
export const FONTES_BUSCA=[
 {id:"financeiro",nome:"💲 Financeiro",table:"financeiro_lancamentos",campos:["descricao","favorecido","documento","status","observacao","conta_bancaria"],data:"vencimento",tipoData:"date",mostrar:["descricao","favorecido","valor","status","vencimento"]},
 {id:"movimentos",nome:"Movimentações financeiras",table:"financeiro_lancamentos",campos:["descricao","favorecido","documento","status","observacao","conta_bancaria"],data:"data_movimento",tipoData:"date",mostrar:["descricao","favorecido","valor","status","data_movimento"]},
 {id:"pagar",nome:"Contas a pagar",table:"contas_pagar",campos:["fornecedor","documento","status","observacao"],data:"vencimento",tipoData:"date",mostrar:["fornecedor","documento","valor","status","vencimento"]},
 {id:"receber",nome:"Contas a receber",table:"contas_receber_fotografias",campos:["cliente","documento","fonte_arquivo"],data:"data_base_fonte",tipoData:"date",mostrar:["cliente","documento","valor_numerico","data_base_fonte"]},
 {id:"producao",nome:"🏭 Produção e OS",table:"os_producao",campos:["os_normalizada","cliente","descricao","posicao"],data:"previsao_data",tipoData:"date",mostrar:["os_normalizada","cliente","descricao","posicao","previsao"]},
 {id:"compras",nome:"📦 Compras e Estoque",table:"compras_cordoes",campos:["os_normalizada","cliente","material","cor","status","observacoes"],mostrar:["os_normalizada","cliente","material","cor","quantidade","status"]},
 {id:"operacional",nome:"Registros operacionais",table:"arthur_registros_operacionais",campos:["setor","referencia","descricao","status","detalhes"],data:"data_referencia",tipoData:"date",mostrar:["setor","referencia","descricao","status","data_referencia","detalhes"],setor:true},
 {id:"arte",nome:"🎨 Conferência de Artes",table:"arthur_conferencias_arte",campos:["cliente","referencia","ordem_servico","produto","search_text"],data:"criado_em",tipoData:"timestamp",mostrar:["cliente","referencia","status","resultado","criado_em"]},
 {id:"conhecimento",nome:"Base de conhecimento",table:"arthur_base_conhecimento",campos:["titulo","modulo","arquivo_nome","conteudo"],data:"criado_em",tipoData:"timestamp",mostrar:["titulo","modulo","arquivo_nome","conteudo","criado_em"],empresa:true},
 {id:"memorias",nome:"Memórias",table:"arthur_memorias",campos:["categoria","chave","conteudo"],mostrar:["categoria","chave","conteudo","atualizado_em"]}
];
export const SETORES=[["producao","🏭 Produção e OS"],["logistica","🚚 Logística e Veículos"],["compras","📦 Compras e Estoque"],["comercial","🤝 Comercial e Clientes"],["auditoria","📊 Auditoria e Balanços"],["arte","🎨 Conferência de Artes"]];
export function zonedInstant(date,time="00:00"){
  const [y,m,d]=date.split("-").map(Number),[h,min]=time.split(":").map(Number);
  const target=Date.UTC(y,m-1,d,h,min,0);
  let guess=target;
  const fmt=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
  for(let i=0;i<3;i++){
    const p=Object.fromEntries(fmt.formatToParts(new Date(guess)).map(x=>[x.type,x.value]));
    const seen=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);
    guess+=target-seen;
  }
  return new Date(guess).toISOString();
}
export function nextDay(date){
 const d=new Date(date+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);
}
export function dateBounds(date,time){
 if(!date)return null;
 const start=zonedInstant(date,time||"00:00");
 return {start,end:time?new Date(Date.parse(start)+60000).toISOString():zonedInstant(nextDay(date))};
}
export function safeTerm(value){return value.trim().replace(/[,%_()"'\\]/g," ").replace(/\s+/g," ").trim().slice(0,120);}
export async function allChats(db,uid){
 let rows=[];
 for(let offset=0;;offset+=500){
  const {data,error}=await db.from("arthur_conversas").select("id,titulo,pasta,arquivado_em,excluir_apos").eq("usuario_id",uid).is("excluir_apos",null).order("atualizado_em",{ascending:false}).range(offset,offset+499);
  if(error)throw error;rows.push(...(data||[]));if(!data||data.length<500)break;
 }
 return rows;
}
export async function searchMessages(db,uid,{chat,folder,term,date,time,offset=0},chats){
 const allowed=chats.filter(c=>(!chat||c.id===chat)&&(!folder||c.pasta===folder));
 if(!allowed.length)return {rows:[],more:false};
 // Supabase limita a URL, então consulta cada conversa em lotes de IDs.
 const bounds=dateBounds(date,time), q=safeTerm(term||"");
 const batches=[];
 for(let i=0;i<allowed.length;i+=100){
  let query=db.from("arthur_mensagens").select("id,conversa_id,papel,conteudo,criado_em").eq("usuario_id",uid).in("conversa_id",allowed.slice(i,i+100).map(c=>c.id));
  if(q)query=query.ilike("conteudo","%"+q+"%");
  if(bounds)query=query.gte("criado_em",bounds.start).lt("criado_em",bounds.end);
  for(let pos=0;pos<=offset+50;pos+=500){
   const {data,error}=await query.order("criado_em",{ascending:true}).order("id",{ascending:true}).range(pos,Math.min(pos+499,offset+50));
   if(error)throw error;batches.push(...(data||[]));if(!data||data.length<500)break;
  }
 }
 batches.sort((a,b)=>Date.parse(a.criado_em)-Date.parse(b.criado_em)||String(a.id).localeCompare(String(b.id),undefined,{numeric:true}));
 return {rows:batches.slice(offset,offset+50),more:batches.length>offset+50};
}
export async function searchSource(db,source,{term,date,time,setor,offset=0}){
 const q=safeTerm(term||"");
 if(date&&!source.data)return {rows:[],more:false,skipped:true};
 if(time&&source.tipoData!=="timestamp")return {rows:[],more:false,skipped:true};
 let cols=[...new Set(["id",...source.mostrar,...source.campos,...(source.data?[source.data]:[])])];
 let query=db.from(source.table).select(cols.join(","));
 if(source.empresa)query=query.eq("empresa_id","MEGA_SUL").eq("ativo",true);
 if(source.id==="memorias")query=query.eq("ativo",true);
 if(source.setor&&setor)query=query.eq("setor",setor);
 if(source.id==="conhecimento"&&setor){
  const labels={financeiro:"Financeiro",producao:"Produ",logistica:"Log",compras:"Compras",comercial:"Comercial",auditoria:"Auditoria",arte:"Artes"};
  if(labels[setor])query=query.ilike("modulo","%"+labels[setor]+"%");
 }
 if(q)query=query.or(source.campos.map(c=>c+".ilike.%"+q+"%").join(","));
 if(date&&source.data){
  if(source.tipoData==="date")query=query.eq(source.data,date);
  else {const b=dateBounds(date,time);query=query.gte(source.data,b.start).lt(source.data,b.end);}
 }
 if(source.data)query=query.order(source.data,{ascending:false,nullsFirst:false});
 else if(source.id==="memorias")query=query.order("atualizado_em",{ascending:false});
 const {data,error}=await query.range(offset,offset+50);
 if(error)throw error;return {rows:(data||[]).slice(0,50),more:(data||[]).length>50};
}
export async function firstOfDay(db,uid,chat,date){
 const b=dateBounds(date);
 const {data,error}=await db.from("arthur_mensagens").select("id,conversa_id,papel,conteudo,criado_em")
 .eq("usuario_id",uid).eq("conversa_id",chat).gte("criado_em",b.start).lt("criado_em",b.end)
 .order("criado_em",{ascending:true}).order("id",{ascending:true}).limit(1).maybeSingle();
 if(error)throw error;return data;
}
export async function searchDays(db,uid,allowed,date,time,offset=0){
 const b=dateBounds(date,time),all=[];
 for(let i=0;i<allowed.length;i+=100){
  for(let pos=0;;pos+=500){
   const {data,error}=await db.from("arthur_mensagens").select("id,conversa_id,papel,conteudo,criado_em")
   .eq("usuario_id",uid).in("conversa_id",allowed.slice(i,i+100).map(c=>c.id))
   .gte("criado_em",b.start).lt("criado_em",b.end).order("criado_em",{ascending:true}).order("id",{ascending:true}).range(pos,pos+499);
   if(error)throw error;all.push(...(data||[]));if(!data||data.length<500)break;
  }
 }
 const first=new Map();
 all.sort((a,b)=>Date.parse(a.criado_em)-Date.parse(b.criado_em)||String(a.id).localeCompare(String(b.id),undefined,{numeric:true}));
 for(const row of all)if(!first.has(row.conversa_id))first.set(row.conversa_id,row);
 const rows=[...first.values()];return {rows:rows.slice(offset,offset+50),more:rows.length>offset+50};
}
export async function copyConversation(db,uid,{chat,date,folder,title,newFolder}){
 const first=await firstOfDay(db,uid,chat,date);
 if(!first)throw new Error("Não há mensagens nessa data para copiar.");
 const {data:source,error:sourceError}=await db.from("arthur_conversas").select("id").eq("id",chat).eq("usuario_id",uid).maybeSingle();
 if(sourceError||!source)throw new Error("Conversa de origem indisponível.");
 const messages=[];
 for(let pos=0;;pos+=500){
  const {data,error}=await db.from("arthur_mensagens").select("id,request_id,papel,conteudo,anexo,criado_em")
   .eq("usuario_id",uid).eq("conversa_id",chat).gte("criado_em",first.criado_em)
   .order("criado_em",{ascending:true}).order("id",{ascending:true}).range(pos,pos+499);
  if(error)throw error;
  messages.push(...(data||[]).filter(m=>Date.parse(m.criado_em)>Date.parse(first.criado_em)||String(m.id).localeCompare(String(first.id),undefined,{numeric:true})>=0));
  if(!data||data.length<500)break;
 }
 let destination=folder;
 if(newFolder){
  const name=newFolder.trim();if(name.length<2||name.length>40)throw new Error("O nome da nova pasta deve ter de 2 a 40 caracteres.");
  const {error}=await db.from("arthur_modulos").insert({empresa_id:"MEGA_SUL",nome:name,icone:"📁"});
  if(error)throw new Error(error.code==="23505"?"Essa pasta já existe. Selecione-a na lista.":error.message);
  destination="📁 "+name;
 }
 if(!destination||!title.trim())throw new Error("Escolha uma pasta e informe o nome do chat.");
 const id=crypto.randomUUID();
 const {error}=await db.from("arthur_conversas").insert({id,usuario_id:uid,titulo:title.trim().slice(0,100),pasta:destination});
 if(error)throw error;
 const requests=new Map();
 const copied=messages.map(m=>{
  const key=m.request_id||"row:"+m.id;
  if(!requests.has(key))requests.set(key,crypto.randomUUID());
  return {usuario_id:uid,conversa_id:id,request_id:requests.get(key),papel:m.papel,conteudo:m.conteudo,anexo:m.anexo,criado_em:m.criado_em};
 });
 try{
  for(let i=0;i<copied.length;i+=200){
   const {error:e}=await db.from("arthur_mensagens").insert(copied.slice(i,i+200));if(e)throw e;
  }
 }catch(e){throw new Error("A conversa de destino foi criada, mas a cópia ficou incompleta. Confira o chat "+title+" antes de tentar novamente.");}
 return id;
}
