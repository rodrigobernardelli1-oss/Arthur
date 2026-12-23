"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "../lib/supabase";
import AccountMenu from "./AccountMenu";
import { AREAS, preLink } from "../lib/pre-lancamentos";
import PushSoundListener from "./PushSoundListener";
import SupportChat from "./SupportChat";
import { runSavedSync } from "../lib/sector-sync-store";
import {useSidebarLayout,setSidebarCollapsed} from "../lib/sidebar-layout";
import SidebarToggle from "./SidebarToggle";
import SystemUpdateBanner from "./SystemUpdateBanner";
import BackgroundJobs from "./BackgroundJobs";
import {useChristmasMode} from "../lib/christmas-mode";
import {ChristmasAtmosphere,ChristmasBrand,ChristmasToggle} from "./ChristmasDecor";
export const MODULOS = [
  ["financeiro", "💲 Financeiro"], ["producao", "🏭 Produção e OS"], ["logistica", "🚚 Logística e Veículos"],
  ["compras", "📦 Compras e Estoque"], ["comercial", "🤝 Comercial e Clientes"], ["auditoria", "📊 Auditoria e Balanços"],
  ["agente", "🧑‍💼 Agente Arthur"], ["trafego-pago", "📣 Tráfego Pago"], ["configuracoes", "⚙️ Configurações"], ["arte", "🎨 Conferência Arte"],
];
export default function Shell({ titulo, sub, children, mobileCompact = false }) {
  const {collapsed}=useSidebarLayout();
  const christmas=useChristmasMode();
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
    <div className={"shell " + (mobileCompact ? "mobile-chat-shell " : "")+(collapsed?"sidebar-collapsed":"")+(christmas.enabled?" christmas-enabled":"")}>
      <ChristmasAtmosphere />
      <PushSoundListener />
      <SupportChat />
      <AccountMenu />
      <nav className="menu arthur-navigation" aria-label="Módulos">
        <div className="navigation-heading"><ChristmasBrand/><h1>Arthur 3.0</h1><ChristmasToggle enabled={christmas.enabled} onToggle={christmas.toggle}/><SidebarToggle/></div>
        {mobileCompact&&<button type="button" className="navigation-folders" title="Abrir módulos e pastas" aria-label="Abrir módulos e pastas" onClick={()=>setSidebarCollapsed(false)}><span aria-hidden="true">▤</span><span className="navigation-label">Pastas e chats</span></button>}
        <a href={preLink(AREAS.some(([k])=>path==="/"+k)?path.slice(1):null)} className={path==="/pre-lancamentos"?"on":""} title="Pré-lançamentos" aria-label="Pré-lançamentos"><span className="navigation-icon" aria-hidden="true">📥</span><span className="navigation-label">Pré-lançamentos</span></a>
        {MODULOS.map(([k,n])=>{const split=n.indexOf(" ");return <a key={k} href={"/"+k} className={path==="/"+k?"on":""} title={n.slice(split+1)} aria-label={n.slice(split+1)}><span className="navigation-icon" aria-hidden="true">{n.slice(0,split)}</span><span className="navigation-label">{n.slice(split+1)}</span></a>;})}
        <a href="/backup" className={path==="/backup"?"on":""} title="Backup" aria-label="Backup"><span className="navigation-icon" aria-hidden="true">💾</span><span className="navigation-label">Backup</span></a>
        <BackgroundJobs />
        <SystemUpdateBanner />
      </nav>
      <style jsx global>{`
        .sidebar-toggle{display:inline-grid;place-items:center;width:34px;height:34px;flex:none;padding:0;border:0;border-radius:9px;background:transparent;color:var(--muted);cursor:pointer}
        .sidebar-toggle:hover,.navigation-folders:hover{background:#8882;color:var(--text)}
        .navigation-heading{display:flex;align-items:center;gap:8px;min-width:0;margin-bottom:16px}
        .navigation-heading h1{margin:0;white-space:nowrap;flex:1}
        .navigation-brand{display:grid;place-items:center;width:30px;height:30px;flex:none;border-radius:10px;background:#303640;color:#f1f3f8;font-size:16px;font-weight:700}
        .navigation-icon{width:22px;display:inline-flex;justify-content:center;flex:none;font-size:16px;line-height:1.3}
        .arthur-navigation a,.menu .navigation-folders{display:flex;align-items:center;gap:9px}
        .menu .navigation-folders{width:100%;margin:0 0 5px;border:0;padding:9px 10px;background:transparent;color:var(--muted);text-align:left}
        .navigation-label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        @media(min-width:761px){
          .shell>.arthur-navigation{position:sticky;top:0;height:100vh;overflow-x:hidden;overflow-y:auto;scrollbar-width:thin;transition:width .25s ease,padding .25s ease;width:232px}
          .arthur-navigation .navigation-label,.navigation-heading h1{transition:opacity .16s ease}
          .sidebar-collapsed>.arthur-navigation{width:58px;padding-left:7px;padding-right:7px}
          .menu .navigation-folders{display:none}
          .sidebar-collapsed .navigation-heading{justify-content:center}
          .sidebar-collapsed .navigation-heading h1,.sidebar-collapsed .navigation-brand,.sidebar-collapsed .navigation-label{display:none}
          .sidebar-collapsed .arthur-navigation a,.sidebar-collapsed .navigation-folders{justify-content:center;padding:10px 0}
          .sidebar-collapsed .navigation-folders{display:flex;justify-content:center}
          .menu .sidebar-toggle{margin:0;padding:0;border:0}
          .desktop-chat-context .sidebar-toggle{width:30px;height:30px}
        }
        @media(max-width:760px){
          .arthur-navigation .sidebar-toggle,.arthur-navigation .navigation-folders,.navigation-brand{display:none}
          .navigation-heading{margin:0;flex:none}
          .navigation-heading h1{margin:0 8px}
        }
        @media(prefers-reduced-motion:reduce){.shell>.arthur-navigation,.navigation-label,.navigation-heading h1{transition:none!important}}
      `}</style>
      <main className={"main " + (mobileCompact ? "mobile-compact-main" : "")}><h2>{titulo}</h2>{sub ? <p className="sub">{sub}</p> : null}{syncError && <p role="status">{syncError} <a href="/configuracoes/atualizar-banco">Ver atualização</a></p>}{children}</main>
    </div>
  );
}


