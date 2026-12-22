"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "../lib/supabase";
import { removePushOnLogout } from "../lib/push-client";
import { AREAS, preLink } from "../lib/pre-lancamentos";
import PushSoundListener from "./PushSoundListener";
import SupportChat from "./SupportChat";
import { runSavedSync } from "../lib/sector-sync-store";
export const MODULOS = [
  ["financeiro", "💲 Financeiro"], ["producao", "🏭 Produção e OS"], ["logistica", "🚚 Logística e Veículos"],
  ["compras", "📦 Compras e Estoque"], ["comercial", "🤝 Comercial e Clientes"], ["auditoria", "📊 Auditoria e Balanços"],
  ["agente", "🧑‍💼 Agente Arthur"], ["trafego-pago", "📣 Tráfego Pago"], ["configuracoes", "⚙️ Configurações"], ["arte", "🎨 Conferência Arte"],
];
export default function Shell({ titulo, sub, children, mobileCompact = false }) {
  const path = usePathname(); const [ok, setOk] = useState(false); const [syncError, setSyncError] = useState("");
  useEffect(() => {
    const savedTheme = window.localStorage.getItem("arthur-theme");
    document.documentElement.dataset.theme = savedTheme === "light" ? "light" : "dark";
    supabase.auth.getSession().then(({ data }) => { if (!data.session) window.location.href = "/login?next="+encodeURIComponent(window.location.pathname+window.location.search); else setOk(true); });
  }, []);
  useEffect(() => {
    if (!ok) return;
    let active = true;
    runSavedSync(false).catch(() => { if (active) setSyncError("Uma atualização pendente precisa de atenção."); });
    return () => { active = false; };
  }, [ok]);
  if (!ok) return <div className="main">Carregando…</div>;
  return (
    <div className={"shell " + (mobileCompact ? "mobile-chat-shell" : "")}>
      <PushSoundListener />
      <SupportChat />
      <nav className="menu">
        <h1>Arthur 3.0</h1>
        <a href={preLink(AREAS.some(([k])=>path==="/"+k)?path.slice(1):null)} className={path==="/pre-lancamentos"?"on":""}>📥 Pré-lançamentos</a>
        {MODULOS.map(([k, n]) => (<a key={k} href={"/" + k} className={path === "/" + k ? "on" : ""}>{n}</a>))}
        <button onClick={async () => { await removePushOnLogout(); await supabase.auth.signOut(); window.location.href = "/login"; }}>Sair</button>
      </nav>
      <main className={"main " + (mobileCompact ? "mobile-compact-main" : "")}><h2>{titulo}</h2>{sub ? <p className="sub">{sub}</p> : null}{syncError && <p role="status">{syncError} <a href="/configuracoes/atualizar-banco">Ver atualização</a></p>}{children}</main>
    </div>
  );
}
