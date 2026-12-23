import {notFound} from "next/navigation";
import Link from "next/link";
import Shell from "../../../components/Shell";
import {systemUpdates,updateDate} from "../../../lib/system-updates";

export default function UpdatePage({params}) {
  const update=systemUpdates.find(item=>item.slug===params.slug);
  if(!update)notFound();
  return <Shell titulo="Atualização do sistema">
    <article style={{maxWidth:760,margin:"20px auto",color:"var(--text)"}}>
      <Link href="/atualizacoes" style={{fontSize:13,color:"var(--muted)"}}>← Todas as atualizações</Link>
      <p style={{color:"var(--muted)",fontSize:12,marginTop:18}}>{updateDate(update.date)} · Suporte Arthur</p>
      <h1 style={{fontSize:"clamp(25px,4vw,38px)",letterSpacing:"-.04em",lineHeight:1.15}}>{update.title}</h1>
      <img src={update.image} alt={update.title} style={{width:"100%",display:"block",borderRadius:18,margin:"20px 0 26px"}}/>
      <p style={{lineHeight:1.7}}>A equipe de Suporte Arthur apresenta as melhorias desta atualização do Arthur 3.0.</p>
      {update.sections.map(section=><section key={section.title} style={{margin:"22px 0"}}>
        <h2 style={{fontSize:19}}>{section.title}</h2>
        <p style={{lineHeight:1.7}}>{section.text}</p>
      </section>)}
    </article>
  </Shell>;
}