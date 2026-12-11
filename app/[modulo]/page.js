"use client";
import Shell from "../../components/Shell";
import { MODULOS } from "../../components/Shell";
import { usePathname } from "next/navigation";
export default function EmBreve() {
  const p = usePathname().slice(1); const m = MODULOS.find(([k]) => k === p);
  return (<Shell titulo={m ? m[1] : "Módulo"} sub="Este módulo ainda não foi montado. Os dados já estão no banco; as telas entram nas próximas versões." />);
}
