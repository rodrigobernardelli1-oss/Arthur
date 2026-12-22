"use client";
import {useEffect,useState} from "react";
import {elapsedSeconds,messageStamp} from "../lib/chat-tempos";
export function MessageTime({value}){
  const stamp=messageStamp(value);
  return <><div className="message-time" title="Horário de Brasília">{stamp?stamp.day+" · "+stamp.time:"Data original indisponível"}</div>
  <style jsx>{`
    .message-time{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10px;line-height:1.35;font-weight:400;letter-spacing:.025em;color:#9db9dc;opacity:.55;white-space:nowrap;user-select:none}
    :global(html[data-theme="light"]) .message-time{color:#18365c;opacity:.55}
  `}</style></>;
}
export function ThinkingClock({start}){
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[start]);
  const seconds=elapsedSeconds(start,now);
  return <span className="thinking-clock">Pensando{seconds!==null?" há "+seconds+"s":"…"}</span>;
}
