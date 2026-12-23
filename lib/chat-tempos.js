const zone="America/Sao_Paulo";
const dayFormat=new Intl.DateTimeFormat("pt-BR",{timeZone:zone,day:"2-digit",month:"2-digit",year:"numeric",weekday:"short"});
const timeFormat=new Intl.DateTimeFormat("pt-BR",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
// Datas 1900 e 1901 foram usadas para ordenar históricos importados.
export function messageStamp(value) {
  if(!value)return null;
  const d=new Date(value);
  if(!Number.isFinite(d.getTime()) || d.getUTCFullYear()<=1901)return null;
  return {day:dayFormat.format(d).replace(/\./g,""),time:timeFormat.format(d)};
}
export function elapsedSeconds(start,end=Date.now()) {
  if(!start)return null;
  const a=new Date(start).getTime(),b=new Date(end).getTime();
  if(!Number.isFinite(a)||!Number.isFinite(b)||b<a)return null;
  return Math.floor((b-a)/1000);
}

export function formatElapsed(seconds) {
 if(!Number.isFinite(seconds)||seconds<0)return "";
 const n=Math.floor(seconds),minutes=Math.floor(n/60);
 return minutes?minutes+"m "+(n%60)+"s":n+"s";
}

