self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("push",event=>{
  let data={};
  try { data=event.data?.json()||{}; } catch {}
  const url=["/financeiro","/configuracoes"].includes(data.url)?data.url:"/financeiro";
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});
    const active=windows.find(c=>c.focused && new URL(c.url).origin===self.location.origin);
    if (active) active.postMessage({type:"ARTHUR_PUSH_SOUND"});
    await self.registration.showNotification(String(data.title||"Arthur").slice(0,80),{
    body:String(data.body||"Há um aviso para conferir.").slice(0,240),
    icon:"/icons/192",badge:"/icons/192",data:{url},tag:"arthur-financeiro"
    });
  })());
});
self.addEventListener("notificationclick",event=>{
  event.notification.close();
  const path=["/financeiro","/configuracoes"].includes(event.notification.data?.url)?event.notification.data.url:"/financeiro";
  const url=new URL(path,self.location.origin).href;
  event.waitUntil((async()=>{
    const clients=await self.clients.matchAll({type:"window",includeUncontrolled:true});
    const existing=clients.find(c=>new URL(c.url).origin===self.location.origin);
    if (existing) { await existing.navigate(url); return existing.focus(); }
    return self.clients.openWindow(url);
  })());
});
