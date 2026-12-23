"use client";
import Link from "next/link";
import {useSystemUpdates} from "../lib/use-system-updates";
import {updateDate} from "../lib/system-updates";
export default function UpdatesView({slug}){
  const {items,canManage,loading,error}=useSystemUpdates();
  if(loading)return <p>Carregando…</p>;
  if(error)return <p role="alert">{error}</p>;
  if(slug){
    const u=items.find(x=>x.slug===slug);
    if(!u)return <p>Atualização indisponível. <Link href="/atualizacoes">Ver atualizações</Link></p>;
    return <article style={{maxWidth:760,margin:"20px auto",color:"var(--text)"}}>
      <Link href="/atualizacoes">← Todas as atualizações</Link>
      <p style={{color:"var(--muted)",fontSize:12,marginTop:18}}>{updateDate(u.date)} · Suporte Arthur</p>
      <h1>{u.title}</h1>
      {u.image&&<img src={u.image} alt={u.title} style={{width:"100%",borderRadius:18}}/>}
      <p>{u.subtitle}</p>
      {(u.sections||[]).map((s,i)=><section key={i} style={{margin:"22px 0"}}><h2>{s.title}</h2><p style={{lineHeight:1.7,whiteSpace:"pre-wrap"}}>{s.text}</p></section>)}
    </article>;
  }
  return <>
    {canManage&&<p><Link href="/atualizacoes/gerenciar">Gerenciar banners</Link></p>}
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(260px,100%),1fr))",gap:16,marginTop:20}}>
      {items.map(u=><Link key={u.slug} href={"/atualizacoes/"+encodeURIComponent(u.slug)} style={{border:"1px solid var(--border)",borderRadius:16,overflow:"hidden",background:"var(--panel)"}}>
        {u.image&&<img src={u.image} alt="" style={{width:"100%",display:"block",aspectRatio:"3/2",objectFit:"cover"}}/>}
        <div style={{padding:14}}><small style={{color:"var(--muted)"}}>{updateDate(u.date)}</small><h3>{u.title}</h3><span>{u.subtitle}</span></div>
      </Link>)}
    </div>
    {!items.length&&<p>Nenhuma atualização ativa.</p>}
  </>;
}
