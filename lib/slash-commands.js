export const COMMANDS = [
 {name:"varredura",label:"Varredura completa",description:"Pesquisa chats, módulos, banco e backups"},
 {name:"baixar",label:"Dar baixa",description:"Confere o título e prepara a baixa financeira"},
 {name:"salvar",label:"Salvar lançamento",description:"Prepara um lançamento para revisão"},
 {name:"excluir",label:"Excluir lançamento",description:"Localiza o registro e pede confirmação"},
 {name:"salvar-padrão",label:"Salvar padrão",description:"Prepara uma regra para os próximos relatórios"},
 {name:"padronizar",label:"Aplicar padrão",description:"Aplica o formato ao conteúdo solicitado"},
 {name:"buscar",label:"Buscar",description:"Localiza informações relacionadas ao pedido"},
 {name:"resumo",label:"Resumo",description:"Resume os pontos principais"},
 {name:"comparar",label:"Comparar",description:"Compara fontes, valores e diferenças"},
 {name:"calcular",label:"Calcular",description:"Mostra cálculos e confere os totais"},
 {name:"pdf",label:"Gerar PDF",description:"Prepara um relatório em PDF para baixar"}
];
export function parseSlash(value=""){
 const text=String(value).trimStart();
 const match=text.match(/^\/([\p{L}-]+)(?=\s|$)\s*/iu);
 const command=match&&COMMANDS.find(c=>normalizeScan(c.name)===normalizeScan(match[1]));
 return command?{command:command.name,request:text.slice(match[0].length)}:{command:"",request:String(value)};
}
export function normalizeScan(v){return String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();}
export function chatCommand(value){
 const explicit=parseSlash(value);
 const q=normalizeScan(explicit.request).trim().replace(/^(?:(?:arthur|por favor)[, ]+)+/,"");
 if (/^(?:baixar|baixe|download|fazer download)\b.*\b(?:pdf|arquivo|anexo)\b/.test(q) ||
     (explicit.command==="baixar" && /^(?:(?:o|este|esse) )?(?:pdf|arquivo|anexo)\b/.test(q)))
   return {...explicit,command:"download"};
 if(explicit.command)return explicit;
 const commands=[
   ["varredura",/^(?:(?:faz|faca|fazer|quero) (?:uma |a )?)?varredura\b/],
   ["salvar-padrão",/^(?:salv[ae]|salvar|guarde|guardar|memorize|siga)\b.{0,65}\b(?:padrao|formato|modelo)\b|^.*\b(?:vire|virar|torne) (?:uma )?regra permanente\b/],
   ["padronizar",/^(?:padroniz[ae]|padronizar|organiz[ae]|organizar|aplique)\b.{0,70}\b(?:padrao|formato|modelo)\b/],
   ["excluir",/^(?:tira|tire|tirar|exclua|excluir|remova|remover|apague|cancele)\b/],
   ["baixar",/^(?:(?:da|de|dar) baixa|baixa|baixe|baixar)\b/],
   ["salvar",/^(?:salva|salve|salvar)\b/]
 ];
 return {...explicit,command:commands.find(([,pattern])=>pattern.test(q))?.[0]||""};
}
const commandText={
 varredura:"Faça uma varredura",baixar:"Dar baixa no título",salvar:"Salvar lançamento",excluir:"Excluir o registro",
 "salvar-padrão":"Salvar padrão",padronizar:"Aplicar o padrão",buscar:"Buscar",resumo:"Resumir",comparar:"Comparar",calcular:"Calcular",pdf:"Gerar PDF"
};
export function commandMessage(value){
 const explicit=parseSlash(value);
 if(!explicit.command)return String(value);
 return [commandText[explicit.command],explicit.request.trim()].filter(Boolean).join(" · ");
}
const stop=new Set(("a o as os um uma uns umas de da do das dos em no na nos nas e ou para por com sem ate sobre que qual quais quanto quanta quantos quantas me meu minha voce preciso quero favor informe informar mostre mostrar mande enviar faca fazer gerar relatorio completo completa todos todas tudo total totais varredura buscar dados informacoes contas conta pagos pagas pago paga pagar pagamento pagamentos aberto abertos abertas vencido vencidos vencidas empresa empresas mega sul financeiro modulo modulos banco bancos chat chats backup backups dia dias mes meses periodo hoje ontem amanha atual atualizado atualizada lista listar resumo comparar calcular pdf").split(" "));
export function scanTerms(request){
 return [...new Set((normalizeScan(request).match(/[a-z0-9]{3,}/g)||[]).filter(t=>!stop.has(t)))].slice(0,20);
}
export function matchesScan(row,terms,request=""){
 const intent=normalizeScan(request);
 // Aplica situação apenas a registros estruturados com status explícito.
 const status=normalizeScan(row?.status||"");
 if(status && /\b(?:pagos|pagas|pagamentos realizados|quitados|quitadas)\b/.test(intent) && !/\b(?:abertos|abertas|a pagar|vencidos|vencidas)\b/.test(intent)){
  if(/\b(?:aberto|aberta|pendente|vencido|vencida|cancelado|cancelada|provisao|programado)\b/.test(status) && !/\b(?:pago|paga|quitado|quitada|liquidado|liquidada)\b/.test(status))return false;
 }
 if(status && /\b(?:em aberto|a pagar|pendentes|vencidos|vencidas)\b/.test(intent) && !/\b(?:pagos|pagas|quitados|quitadas)\b/.test(intent)){
  if(/\b(?:pago|paga|quitado|quitada|liquidado|liquidada|cancelado|cancelada)\b/.test(status))return false;
 }

 if(!terms.length)return true;
 const months=["janeiro","fevereiro","marco","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
 const raw=JSON.stringify(row);
 const dates=[...raw.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)].map(m=>m[3]+"/"+m[2]+"/"+m[1]+" "+(months[Number(m[2])-1]||""));
 const hay=normalizeScan(raw+" "+dates.join(" "));
 return terms.some(t=>hay.includes(normalizeScan(t)));
}

