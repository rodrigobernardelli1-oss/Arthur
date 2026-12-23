export const COMMANDS = [
 {name:"varredura",label:"Varredura completa",description:"Pesquisa chats, módulos, banco e backups"},
 {name:"buscar",label:"Buscar",description:"Localiza informações relacionadas ao pedido"},
 {name:"resumo",label:"Resumo",description:"Resume os pontos principais"},
 {name:"comparar",label:"Comparar",description:"Compara fontes, valores e diferenças"},
 {name:"calcular",label:"Calcular",description:"Mostra cálculos e confere os totais"},
 {name:"pdf",label:"Gerar PDF",description:"Prepara um relatório em PDF para baixar"}
];
export function parseSlash(value=""){
 const match=String(value).trimStart().match(/^\/([a-z]+)(?=\s|$)\s*/i);
 const command=match&&COMMANDS.find(c=>c.name===match[1].toLowerCase());
 return command?{command:command.name,request:String(value).trimStart().slice(match[0].length)}:{command:"",request:String(value)};
}
export function normalizeScan(v){return String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();}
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

