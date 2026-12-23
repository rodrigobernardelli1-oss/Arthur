"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {supabase} from "../lib/supabase";

export default function BackgroundJobs() {
  const [jobs,setJobs]=useState([]);
  useEffect(()=>{
    let live=true,timer;
    async function poll(){
      try {
        const {data:session}=await supabase.auth.getSession();
        if(!session.session){if(live)setJobs([]);return;}
        const since=new Date(Date.now()-30*60*1000).toISOString();
        const {data,error}=await supabase.from("arthur_chat_jobs")
          .select("id,conversa_id,status,progresso,atualizado_em")
          .eq("usuario_id",session.session.user.id)
          .in("status",["queued","running","complete","error"])
          .gte("atualizado_em",since).order("atualizado_em",{ascending:false}).limit(8);
        if(live&&!error)setJobs(data||[]);
      } catch {} finally {if(live)timer=setTimeout(poll,15000);}
    }
    void poll();return()=>{live=false;clearTimeout(timer);};
  },[]);
  if(!jobs.length)return null;
  const running=jobs.filter(j=>["queued","running"].includes(j.status)).length;
  return <aside className="background-jobs">
    <details open={running>0?true:undefined}>
      <summary>Atividades {running>0?"· "+running+" em andamento":""}</summary>
      <div>{jobs.map(j=><Link key={j.id} href={"/agente?conversa="+encodeURIComponent(j.conversa_id)}>
        <span>{j.status==="running"?"Em andamento":j.status==="queued"?"Na fila":j.status==="complete"?"Concluída":"Precisa de atenção"}</span>
        <small>{j.status==="running"?(j.progresso||"Processando"):j.status==="error"?"Abra a conversa para conferir":"Abrir conversa"}</small>
      </Link>)}</div>
    </details>
    <style jsx global>{`
      .background-jobs{margin:12px 6px 48px;font-size:11px;color:var(--muted)}
      .background-jobs summary{cursor:pointer;padding:5px 0}
      .background-jobs details>div{max-height:180px;overflow:auto}
      .menu .background-jobs a{display:grid;gap:2px;padding:5px 3px;font-size:11px;margin:0}
      .background-jobs small{font-size:10px;opacity:.8}
      .sidebar-collapsed .background-jobs{display:none}
      @media(max-width:760px){.background-jobs{display:none}}
    `}</style>
  </aside>;
}