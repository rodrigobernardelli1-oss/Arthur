import Link from "next/link";
import Shell from "../../components/Shell";
import {systemUpdates,updateDate} from "../../lib/system-updates";
export default function UpdatesPage(){
  return <Shell titulo="Atualizações do sistema">
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(260px,100%),1fr))",gap:16,marginTop:20}}>
      {systemUpdates.map(u=><Link key={u.slug} href={"/atualizacoes/"+u.slug} style={{border:"1px solid var(--border)",borderRadius:16,overflow:"hidden",background:"var(--panel)"}}>
        <img src={u.image} alt="" style={{width:"100%",display:"block",aspectRatio:"3/2",objectFit:"cover"}}/>
        <div style={{padding:14}}><small style={{color:"var(--muted)"}}>{updateDate(u.date)}</small><h3>{u.title}</h3><span>{u.subtitle}</span></div>
      </Link>)}
    </div>
  </Shell>;
}