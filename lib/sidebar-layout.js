"use client";
import {useSyncExternalStore} from "react";
const key="arthur-sidebar-collapsed",event="arthur-sidebar-layout";
function snapshot(){try{return localStorage.getItem(key)==="1";}catch{return false;}}
function subscribe(cb){window.addEventListener(event,cb);window.addEventListener("storage",cb);return()=>{window.removeEventListener(event,cb);window.removeEventListener("storage",cb);};}
const server=()=>false;
export function setSidebarCollapsed(value){try{localStorage.setItem(key,value?"1":"0");}catch{}window.dispatchEvent(new Event(event));}
export function useSidebarLayout(){const collapsed=useSyncExternalStore(subscribe,snapshot,server);return {collapsed,toggle:()=>setSidebarCollapsed(!snapshot())};}
function desktop(){return window.matchMedia("(min-width: 761px)").matches;}
function subscribeDesktop(cb){const m=window.matchMedia("(min-width: 761px)");m.addEventListener("change",cb);return()=>m.removeEventListener("change",cb);}
export function useDesktopSidebarCollapsed(){const collapsed=useSyncExternalStore(subscribe,snapshot,server);const isDesktop=useSyncExternalStore(subscribeDesktop,desktop,server);return collapsed&&isDesktop;}

