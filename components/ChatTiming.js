"use client";
import {useEffect,useState} from "react";
import {elapsedSeconds,messageStamp} from "../lib/chat-tempos";
export function MessageTime({value}){
  const stamp=messageStamp(value);
  return <div className="message-time" title="Horário de Brasília">{stamp?stamp.day+" · "+stamp.time:"Data original indisponível"}</div>;
}
export function ThinkingClock({start}){
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[start]);
  const seconds=elapsedSeconds(start,now);
  return <span className="thinking-clock">Pensando{seconds!==null?" há "+seconds+"s":"…"}</span>;
}
