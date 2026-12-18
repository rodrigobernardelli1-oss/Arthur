"use client";
import { useEffect } from "react";
import { cashSoundEnabled, unlockCashSound, playCashSound } from "../lib/cash-sound";
export default function PushSoundListener() {
  useEffect(()=>{
    const unlock=()=>{ if (cashSoundEnabled()) void unlockCashSound(); };
    const receive=e=>{ if (e.data?.type==="ARTHUR_PUSH_SOUND" && cashSoundEnabled() && document.visibilityState==="visible") playCashSound(); };
    document.addEventListener("pointerdown",unlock);
    document.addEventListener("keydown",unlock);
    navigator.serviceWorker?.addEventListener("message",receive);
    return ()=>{
      document.removeEventListener("pointerdown",unlock);
      document.removeEventListener("keydown",unlock);
      navigator.serviceWorker?.removeEventListener("message",receive);
    };
  },[]);
  return null;
}
