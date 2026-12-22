"use client";
import { useEffect } from "react";
import { cashSoundEnabled, unlockCashSound, playCashSound } from "../lib/cash-sound";
export default function PushSoundListener() {
  useEffect(()=>{
    // Atualiza o worker já instalado para que os links novos sejam reconhecidos.
    if("serviceWorker" in navigator) {
      void navigator.serviceWorker.getRegistration("/").then(reg=>{
        if(reg)return navigator.serviceWorker.register("/arthur-push-sw.js?v=2",{scope:"/",updateViaCache:"none"});
      }).catch(()=>{});
    }
    const unlock=()=>{if (cashSoundEnabled()) void unlockCashSound();};
    const receive=e=>{
      if (e.data?.type==="ARTHUR_PUSH_SOUND" && cashSoundEnabled() && document.visibilityState==="visible")
        void unlockCashSound().then(ok=>{if(ok) playCashSound();});
    };
    for (const event of ["click","touchend","pointerup","keydown"]) document.addEventListener(event,unlock,{passive:true});
    document.addEventListener("visibilitychange",unlock);
    navigator.serviceWorker?.addEventListener("message",receive);
    return ()=>{
      for (const event of ["click","touchend","pointerup","keydown"]) document.removeEventListener(event,unlock);
      document.removeEventListener("visibilitychange",unlock);
      navigator.serviceWorker?.removeEventListener("message",receive);
    };
  },[]);
  return null;
}
