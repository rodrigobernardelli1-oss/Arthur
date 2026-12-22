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

function stageType(label){
  const text=String(label||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  if(/arquivo|anexo|documento|lendo|leitura|arte/.test(text))return "read";
  if(/busc|procur|dados|registros|memoria|consulta/.test(text))return "search";
  if(/salv|grav|finaliz/.test(text))return "save";
  return "analyze";
}
export function ThinkingStage({label}){
  const type=stageType(label);
  return <div className={"thinking-stage "+type} key={label}>
    <span className="stage-icon" aria-hidden="true">
      {type==="search"?<svg viewBox="0 0 16 16"><circle cx="6.5" cy="6.5" r="4"/><path d="m9.5 9.5 4 4"/></svg>:
       type==="read"?<svg viewBox="0 0 16 16"><path d="M4 2.5h5l3 3v8H4zM9 2.5v3h3"/><path className="scan-line" d="M5.5 8h5"/></svg>:
       type==="save"?<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="m5.5 8 1.7 1.8 3.5-4"/></svg>:
       <span className="dots"><i/><i/><i/></span>}
    </span>
    <span className="stage-label">{label}</span>
    <style jsx>{`
      .thinking-stage{display:flex;align-items:center;gap:7px;margin-top:4px;min-height:18px;animation:appear .25s ease-out}
      .stage-icon{width:16px;height:16px;display:grid;place-items:center;flex:none;color:#99aac1}
      svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.35;stroke-linecap:round;stroke-linejoin:round}
      .stage-label{font-size:11.5px;line-height:1.45;color:#92949f}
      @supports (background-clip:text) or (-webkit-background-clip:text){
        .stage-label{background:linear-gradient(100deg,#92949f 0%,#92949f 34%,#f3f6ff 49%,#92949f 64%,#92949f 100%);background-size:220% 100%;background-position:120% center;-webkit-background-clip:text;background-clip:text;color:transparent;animation:shine 2.6s ease-in-out infinite}
        :global(html[data-theme="light"]) .stage-label{background-image:linear-gradient(100deg,#646975 0%,#646975 34%,#234a83 49%,#646975 64%,#646975 100%)}
      }
      .search svg{animation:look 1.8s ease-in-out infinite}
      .scan-line{animation:scan 1.6s ease-in-out infinite}
      .save svg{animation:fade 1.8s ease-in-out infinite}
      .dots{display:flex;gap:2px;align-items:center}
      .dots i{width:3px;height:3px;border-radius:50%;background:currentColor;animation:fade 1.2s ease-in-out infinite}
      .dots i:nth-child(2){animation-delay:.15s}.dots i:nth-child(3){animation-delay:.3s}
      @keyframes shine{from{background-position:120% center}to{background-position:-100% center}}
      @keyframes appear{from{opacity:0;transform:translateY(2px)}to{opacity:1;transform:translateY(0)}}
      @keyframes look{0%,100%{transform:translateX(0)}50%{transform:translateX(1.5px)}}
      @keyframes scan{0%,100%{transform:translateY(0)}50%{transform:translateY(3px)}}
      @keyframes fade{0%,100%{opacity:.45}50%{opacity:1}}
      @media(prefers-reduced-motion:reduce){*,svg,.scan-line,.dots i,.stage-label{animation:none!important}.stage-label{background:none;color:#92949f}:global(html[data-theme="light"]) .stage-label{color:#646975}}
    `}</style>
  </div>;
}
