"use client";
import {useSyncExternalStore} from "react";
const key="arthur-christmas-mode", event="arthur-christmas-mode-change";
function snapshot(){
  try{return localStorage.getItem(key)!=="off";}catch{return true;}
}
function subscribe(callback){
  window.addEventListener("storage",callback);
  window.addEventListener(event,callback);
  return ()=>{window.removeEventListener("storage",callback);window.removeEventListener(event,callback);};
}
export function useChristmasMode(){
  const enabled=useSyncExternalStore(subscribe,snapshot,()=>true);
  function toggle(){
    try{localStorage.setItem(key,snapshot()?"off":"on");}catch{return;}
    window.dispatchEvent(new Event(event));
  }
  return {enabled,toggle};
}
