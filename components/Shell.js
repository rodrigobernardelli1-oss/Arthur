"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "../lib/supabase";
export const MODULOS = [
  ["financeiro", "💲 Financeiro"], ["producao", "🏭 Produção e OS"], ["logistica", "🚚 Logística e Veículos"],
  ["compras", "📦 Compras e Estoque"], ["comercial", "🤝 Comercial e Clientes"], ["auditoria", "📊 Auditoria e Balanços"],
  ["agente", "🧑‍💼 Agente Arthur"], ["trafego-pago", "📣 Tráfego Pago"], ["configuracoes", "⚙️ Configurações"], ["arte", "🎨 Conferência Arte"],
];
export default function Shell({ titulo, sub, children, mobileCompact = false }) {
  const path = usePathname(); const [ok, setOk] = useState(false);
  useEffect(() => {
    const savedTheme = window.localStorage.getItem("arthur-theme");
    document.documentElement.dataset.theme = savedTheme === "light" ? "light" : "dark";
    supabase.auth.getSession().then(({ data }) => { if (!data.session) window.location.href = "/login"; else setOk(true); });
  }, []);
  if (!ok) return <div className="main">Carregando…</div>;
  return (
    <div className={"shell " + (mobileCompact ? "mobile-chat-shell" : "")}>
      <nav className="menu">
        <h1>Arthur 3.0</h1>
        {MODULOS.map(([k, n]) => (<a key={k} href={"/" + k} className={path === "/" + k ? "on" : ""}>{n}</a>))}
        <button onClick={async () => { await supabase.auth.signOut(); window.location.href = "/login"; }}>Sair</button>
      </nav>
      <main className={"main " + (mobileCompact ? "mobile-compact-main" : "")}><h2>{titulo}</h2>{sub ? <p className="sub">{sub}</p> : null}{children}</main>
    </div>
  );
}
