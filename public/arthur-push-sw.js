function safePath(value){
  if(["/financeiro","/financeiro/alertas","/configuracoes"].includes(value))return value;
  try{
    const u=new URL(value,self.location.origin);
    if(u.origin===self.location.origin&&u.pathname==="/agente"&&u.searchParams.get("suporte")==="1"&&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u.searchParams.get("thread")||""))return "/agente?suporte=1&thread="+encodeURIComponent(u.searchParams.get("thread"));
    if(u.origin===self.location.origin&&u.pathname==="/agente"&&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u.searchParams.get("conversa")||"")&&
      /^[a-zA-Z0-9-]{1,80}$/.test(u.searchParams.get("mensagem")||""))return "/agente?pasta=boletos&conversa="+encodeURIComponent(u.searchParams.get("conversa"))+"&mensagem="+encodeURIComponent(u.searchParams.get("mensagem"));
  }catch{}
  return "/financeiro";
}
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("push",event=>{
  let data={};
  try { data=event.data?.json()||{}; } catch {}
  const url=safePath(data.url);
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});
    const visible=windows.filter(c=>c.visibilityState==="visible" && new URL(c.url).origin===self.location.origin);
    const active=visible.find(c=>c.focused)||visible[0];
    if (active) active.postMessage({type:"ARTHUR_PUSH_SOUND"});
    await self.registration.showNotification(String(data.title||"Arthur").slice(0,80),{
    body:String(data.body||"Há um aviso para conferir.").slice(0,240),
    icon:"/icons/192",badge:"/icons/192",data:{url},tag:String(data.tag||"arthur-financeiro").slice(0,80)
    });
  })());
});
self.addEventListener("notificationclick",event=>{
  event.notification.close();
  const path=safePath(event.notification.data?.url);
  const url=new URL(path,self.location.origin).href;
  event.waitUntil((async()=>{
    const clients=await self.clients.matchAll({type:"window",includeUncontrolled:true});
    const same=clients.filter(c=>new URL(c.url).origin===self.location.origin);
    const existing=same.find(c=>c.focused)||same[0];
    if(existing){
      try {
        const navigated=await existing.navigate(url);
        if(navigated)return await navigated.focus();
      } catch {}
    }
    return self.clients.openWindow(url);
  })());
});
