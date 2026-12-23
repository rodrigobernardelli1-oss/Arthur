"use client";
import {useSidebarLayout} from "../lib/sidebar-layout";
export default function SidebarToggle({className=""}){
 const {collapsed,toggle}=useSidebarLayout();
 return <button type="button" className={"sidebar-toggle "+className} onClick={toggle} aria-label={collapsed?"Expandir módulos e pastas":"Recolher módulos e pastas"} title={collapsed?"Expandir barra lateral":"Recolher barra lateral"} aria-expanded={!collapsed}>
  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>{collapsed?<path d="m13 9 3 3-3 3"/>:<path d="m16 9-3 3 3 3"/>}</svg>
 </button>;
}

