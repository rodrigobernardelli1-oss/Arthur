import Shell from "../../../components/Shell";
import UpdatesView from "../../../components/UpdatesView";
export default async function UpdatePage({params}){
  const {slug}=await params;
  return <Shell titulo="Atualização do sistema"><UpdatesView slug={slug}/></Shell>;
}
