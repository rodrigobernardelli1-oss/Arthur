"use client";
import Shell from "../../components/Shell";
import { MODULOS } from "../../components/Shell";
import { usePathname } from "next/navigation";
import ArthurChat from "../../components/ArthurChat";

export default function EmBreve() {
  const p = usePathname().slice(1);
  const m = MODULOS.find(([k]) => k === p);
  if (p === "arte") {
    return (
      <ArthurChat
        initialFolder="🎨 Conferência de Artes"
        lockFolder={true}
        artMode={true}
        titulo="🎨 Conferência Arte"
        subtitulo="Envie a arte e os arquivos de referência. Arthur compara a REF, o gabarito, a OS e o arquivo final."
      />
    );
  }
  return <Shell titulo={m ? m[1] : "Módulo"} sub="Este módulo ainda não foi montado. Os dados já estão no banco; as telas entram nas próximas versões." />;
}
