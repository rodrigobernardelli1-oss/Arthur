"use client";
import { useEffect, useState } from "react";
import { currentSubscription, publicKeyBytes, pushRequest } from "../lib/push-client";
const initial={due:true,leadDays:1,daily:false,lowBalance:false,threshold:0,showAmounts:false};
export default function PushSettings() {
  const [prefs,setPrefs]=useState(initial),[ready,setReady]=useState(false),[supported,setSupported]=useState(false);
  const [enabled,setEnabled]=useState(false),[busy,setBusy]=useState(true),[notice,setNotice]=useState(""),[permission,setPermission]=useState("default");
  const [iosBrowser,setIosBrowser]=useState(false);
  useEffect(()=>{
    let active=true;
    (async()=>{
      const ios=/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
      const standalone=window.matchMedia("(display-mode: standalone)").matches || navigator.standalone===true;
      const supported=window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (active) {setSupported(supported);setIosBrowser(ios&&!standalone);if ("Notification" in window) setPermission(Notification.permission);}
      const config=await fetch("/api/push/config",{cache:"no-store"}).then(r=>r.json());
      if (active) setReady(config.ready);
      if (supported && config.ready) {
        const sub=await currentSubscription();
        if (sub) {
          const state=await pushRequest("status",sub);
          if (active) {setEnabled(state.enabled && Notification.permission==="granted");setPrefs(state.preferences||initial);}
        }
      }
    })().catch(()=>{if(active) setNotice("Não foi possível verificar a configuração deste aparelho.");})
      .finally(()=>{if(active) setBusy(false);});
    return ()=>{active=false;};
  },[]);
  const change=(key,value)=>setPrefs(p=>({...p,[key]:value}));
  async function enable() {
    setBusy(true);setNotice("");
    try {
      const result=await Notification.requestPermission();
      setPermission(result);
      if (result!=="granted") throw new Error("Permita notificações nas configurações do navegador ou do aparelho.");
      const config=await fetch("/api/push/config",{cache:"no-store"}).then(r=>r.json());
      if (!config.ready) throw new Error("As notificações ainda precisam ser configuradas pelo administrador.");
      const registration=await navigator.serviceWorker.register("/arthur-push-sw.js",{scope:"/"});
      await navigator.serviceWorker.ready;
      const sub=await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({
        userVisibleOnly:true,applicationServerKey:publicKeyBytes(config.publicKey)
      });
      await pushRequest("save",sub,prefs);setEnabled(true);setNotice("Notificações ativadas neste aparelho.");
    } catch(e) {setNotice(e.message||"Não foi possível ativar as notificações.");}
    finally {setBusy(false);}
  }
  async function action(kind) {
    setBusy(true);setNotice("");
    try {
      const sub=await currentSubscription();
      if (!sub) throw new Error("Ative as notificações neste aparelho primeiro.");
      if (kind==="remove") {
        await pushRequest("remove",sub);await sub.unsubscribe();setEnabled(false);setNotice("Notificações desativadas neste aparelho.");
      } else {
        await pushRequest(kind,sub,prefs);
        setNotice(kind==="test"?"Notificação de teste enviada ao serviço de entrega.":"Preferências salvas.");
      }
    } catch(e) {setNotice(e.message||"Não foi possível concluir a operação.");}
    finally {setBusy(false);}
  }
  return <div className="settings-section">
    <div className="section-heading"><span className="section-symbol">🔔</span><div><h3>Notificações</h3><p>Receba alertas financeiros neste aparelho, inclusive com o Arthur fechado.</p></div></div>
    <div className="settings-card">
      <h4>Notificações neste aparelho</h4>
      <p className="field-hint">{enabled?"Ativas neste aparelho.":"Desativadas neste aparelho."} Os avisos diários são programados para as 08h de Brasília.</p>
      {iosBrowser && <p className="field-hint">No iPhone ou iPad, adicione o Arthur à Tela de Início pelo Safari e abra o app instalado para ativar.</p>}
      {!ready && <p className="field-hint">A configuração do servidor ainda está pendente.</p>}
      {!supported && <p className="field-hint">Este navegador não oferece notificações push neste contexto. Abra o app instalado em um navegador compatível.</p>}
      {permission==="denied" && <p className="field-hint">A permissão foi bloqueada. Libere notificações nas configurações do aparelho.</p>}
      <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:12}}>
        {!enabled ? <button type="button" className="primary-button" disabled={busy||!ready||!supported||iosBrowser||permission==="denied"} onClick={enable}>Ativar notificações</button> : <>
          <button type="button" className="primary-button" disabled={busy} onClick={()=>action("test")}>Enviar teste</button>
          <button type="button" disabled={busy} onClick={()=>action("remove")}>Desativar neste aparelho</button>
        </>}
      </div>
    </div>
    <div className="settings-card">
      <h4>Tipos de alerta</h4>
      <div style={{display:"grid",gap:14}}>
        <label><input type="checkbox" checked={prefs.due} onChange={e=>change("due",e.target.checked)}/> Contas vencidas e próximas do vencimento</label>
        <label>Antecedência <select value={prefs.leadDays} onChange={e=>change("leadDays",Number(e.target.value))}>
          {[0,1,2,3,7].map(n=><option key={n} value={n}>{n===0?"No dia":n+" dia(s) antes"}</option>)}
        </select></label>
        <label><input type="checkbox" checked={prefs.daily} onChange={e=>change("daily",e.target.checked)}/> Resumo financeiro diário</label>
        <label><input type="checkbox" checked={prefs.lowBalance} onChange={e=>change("lowBalance",e.target.checked)}/> Avisar sobre saldo baixo</label>
        {prefs.lowBalance && <label>Limite por conta (R$) <input type="number" min="0" step="0.01" value={prefs.threshold} onChange={e=>change("threshold",e.target.value)}/></label>}
        <label><input type="checkbox" checked={prefs.showAmounts} onChange={e=>change("showAmounts",e.target.checked)}/> Mostrar nomes e valores na tela bloqueada</label>
        <small>Desativado, o aviso mostra apenas a quantidade de contas ou a indicação de saldo baixo. Ative para exibir valores e detalhes financeiros.</small>
      </div>
      {enabled && <button type="button" className="primary-button" disabled={busy} style={{marginTop:14}} onClick={()=>action("save")}>Salvar preferências</button>}
    </div>
    {notice && <p role="status" className="field-hint">{notice}</p>}
  </div>;
}
