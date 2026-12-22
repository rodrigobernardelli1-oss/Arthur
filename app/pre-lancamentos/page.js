import Shell from "../../components/Shell";
import PreLancamentos from "../../components/PreLancamentos";
export const dynamic="force-dynamic";
export default function Page({searchParams}) {
  return <Shell titulo="Pré-lançamentos" sub="Prepare, confira e confirme cada alteração antes de gravar nos módulos.">
    <PreLancamentos initialArea={searchParams?.modulo} registro={searchParams?.registro} />
  </Shell>;
}
