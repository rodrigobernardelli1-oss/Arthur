"use client";
import CashSoundSettings from "./CashSoundSettings";
import { supabase } from "../lib/supabase";
import { useEffect, useState } from "react";
import { TEST_SCENARIOS } from "../lib/push-format";
import { currentSubscription, publicKeyBytes, pushRequest, broadcastPushTest,sendRealBoletos } from "../lib/push-client";
const initial={due:true,leadDays:7,daily:false,lowBalance:false,threshold:0,showAmounts:false,
  boletoLeadVersion:1,boletoEnabled:true,boletoDays:[1,2,3,4,5],boletoHours:[8,14],boletoLead:[3,5,7],boletoOverdue:true,boletoToday:true,boletoDetails:true};
const weekdays=["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
export default function PushSettings() {
  const [prefs,setPrefs]=useState(initial),[ready,setReady]=useState(false),[supported,setSupported]=useState(false);
  const [enabled,setEnabled]=useState(false),[busy,setBusy]=useState(true),[notice,setNotice]=useState(""),[permission,setPermission]=useState("default");
  const [iosBrowser,setIosBrowser]=useState(false),[diagnostic,setDiagnostic]=useState(null);
  const [scenario,setScenario]=useState("vencimento");
  const preview=TEST_SCENARIOS.find(s=>s.id===scenario);
  useEffect(()=>{
    let active=true;
    (async()=>{
      const ios=/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
      const standalone=window.matchMedia("(display-mode: standalone)").matches || navigator.standalone===true;
      const supported=window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (active) {setSupported(supported);setIosBrowser(ios&&!standalone);if ("Notification" in window) setPermission(Notification.permission);}
      const {data:sessionData}=await supabase.auth.getSession();
      const token=sessionData?.session?.access_token;
      const config=await fetch("/api/push/config",{cache:"no-store",headers:token?{Authorization:"Bearer "+token}:{}}).then(r=>r.json());
      if (active) {setReady(config.ready);setDiagnostic(config.issue?{issue:config.issue,failures:config.failures||[]}:null);}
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
  const toggle=(key,n)=>setPrefs(p=>({...p,[key]:p[key].includes(n)?p[key].filter(v=>v!==n):[...p[key],n].sort((a,b)=>a-b)}));
  async function enable() {
    setBusy(true);setNotice("");
    try {
      const result=await Notification.requestPermission();
      setPermission(result);
      if (result!=="granted") throw new Error("Permita notificações nas configurações do navegador ou do aparelho.");
      const config=await fetch("/api/push/config",{cache:"no-store"}).then(r=>r.json());
      if (!config.ready) throw new Error("As notificações ainda precisam ser configuradas pelo administrador.");
      const registration=await navigator.serviceWorker.register("/arthur-push-sw.js?v=2",{scope:"/",updateViaCache:"none"});
      await navigator.serviceWorker.ready;
      const sub=await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({
        userVisibleOnly:true,applicationServerKey:publicKeyBytes(config.publicKey)
      });
      const saved=await pushRequest("save",sub,prefs);if(saved.preferences)setPrefs(saved.preferences);setEnabled(true);setNotice("Notificações ativadas neste aparelho.");
    } catch(e) {setNotice(e.message||"Não foi possível ativar as notificações.");}
    finally {setBusy(false);}
  }
  async function testAll(model) {
    setBusy(true);setNotice("");
    try {
      const {sent,failed,total}=await broadcastPushTest(model||scenario);
      setNotice(total ? "Teste enviado a "+sent+" de "+total+" aparelho(s) vinculado(s). Falhas: "+failed+"." : "Nenhum aparelho vinculado à sua conta. Ative as notificações em cada aparelho.");
    } catch(e) {setNotice(e.message||"Não foi possível enviar o teste.");}
    finally {setBusy(false);}
  }
  async function realBoletos(){
    setBusy(true);setNotice("");
    try{
      const r=await sendRealBoletos();
      setNotice(r.boletos?("Boletos reais enviados a "+r.sent+" de "+r.total+" aparelho(s). Falhas: "+r.failed+"."):
        "Nenhum boleto em aberto confirmado para os próximos 7 dias ou atrasado. Aparelhos vinculados: "+r.total+".");
    }catch(e){setNotice(e.message);}finally{setBusy(false);}
  }
  async function action(kind) {
    setBusy(true);setNotice("");
    try {
      const sub=await currentSubscription();
      if (!sub) throw new Error("Ative as notificações neste aparelho primeiro.");
      if (kind==="remove") {
        await pushRequest("remove",sub);await sub.unsubscribe();setEnabled(false);setNotice("Notificações desativadas neste aparelho.");
      } else {
        const result=await pushRequest(kind,sub,prefs,kind==="test"?scenario:undefined);if(kind==="save"&&result.preferences)setPrefs(result.preferences);
        setNotice(kind==="test"?"Teste aceito pelo serviço de entrega. Confira a notificação no aparelho.":"Preferências salvas.");
      }
    } catch(e) {setNotice(e.message||"Não foi possível concluir a operação.");}
    finally {setBusy(false);}
  }
  return <div className="settings-section">
    <div className="section-heading"><span className="section-symbol">🔔</span><div><h3>Notificações</h3><p>Receba alertas financeiros neste aparelho, inclusive com o Arthur fechado.</p></div></div>
    <div className="settings-card">
      <h4>Notificações neste aparelho</h4>
      <p className="field-hint">{enabled?"Ativas neste aparelho.":"Desativadas neste aparelho."} Os horários dos boletos são configurados abaixo, no fuso de Brasília.</p>
      {iosBrowser && <p className="field-hint">No iPhone ou iPad, adicione o Arthur à Tela de Início pelo Safari e abra o app instalado para ativar.</p>}
      {!ready && <p className="field-hint">A configuração do servidor ainda está pendente.{diagnostic&&<> {diagnostic.issue}{diagnostic.failures.length>0&&" · "+diagnostic.failures.map(f=>f.area+" ("+f.code+")").join(", ")}</>}</p>}
      {!supported && <p className="field-hint">Este navegador não oferece notificações push neste contexto. Abra o app instalado em um navegador compatível.</p>}
      {permission==="denied" && <p className="field-hint">A permissão foi bloqueada. Libere notificações nas configurações do aparelho.</p>}
      <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:12}}>
        {!enabled ? <button type="button" className="primary-button" disabled={busy||!ready||!supported||iosBrowser||permission==="denied"} onClick={enable}>Ativar notificações</button> : <>
          
          <button type="button" disabled={busy} onClick={()=>action("remove")}>Desativar neste aparelho</button>
        </>}
      </div>
    </div>
    <div className="settings-card">
      <h4>🧪 Testar disparo</h4>
      <p className="field-hint">Escolha um modelo para enviar a todos os aparelhos vinculados à sua conta. Os dados do teste são fictícios.</p>
      <label style={{display:"grid",gap:6,marginTop:12}}>Modelo de notificação
        <select value={scenario} onChange={e=>setScenario(e.target.value)}>
          {TEST_SCENARIOS.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </label>
      <div aria-label="Prévia da notificação" style={{marginTop:12,padding:14,border:"1px solid var(--border)",borderRadius:14,background:"var(--panel-soft)"}}>
        <small style={{color:"var(--muted)"}}>PRÉVIA · DADOS DE EXEMPLO</small>
        <div style={{marginTop:6,fontWeight:650}}>{preview.title}</div>
        {preview.rows.map(([label,value])=><div key={label} style={{display:"flex",justifyContent:"space-between",gap:12,marginTop:5}}>
          <span>{label}</span><strong>{value}</strong>
        </div>)}
      </div>
      <button type="button" className="primary-button" style={{marginTop:12}} disabled={busy||!ready} onClick={()=>void testAll()}>🔔 Enviar teste a todos os aparelhos</button>
      {!enabled && <p className="field-hint">Ative as notificações em cada aparelho que deseja incluir.</p>}
      <small className="field-hint">O destaque em negrito aparece nesta prévia. O celular controla a fonte da notificação.</small>
    </div>
    <div className="settings-card">
      <h4>🧾 Notificações de boletos</h4>
      <p className="field-hint">Ativas por padrão de segunda a sexta, às 08h e 14h de Brasília. Só entram títulos em aberto.</p>
      <div style={{display:"grid",gap:12}}>
       <label><input type="checkbox" checked={prefs.boletoEnabled} onChange={e=>change("boletoEnabled",e.target.checked)}/> Ativar avisos de boletos</label>
       <div><strong>Dias da semana</strong><div style={{display:"flex",gap:10,flexWrap:"wrap"}}>{weekdays.map((d,i)=><label key={d}><input type="checkbox" checked={prefs.boletoDays.includes(i)} onChange={()=>toggle("boletoDays",i)}/> {d}</label>)}</div></div>
       <div><strong>Horários de envio</strong><div style={{display:"flex",gap:10,flexWrap:"wrap"}}>{Array.from({length:24},(_,i)=><label key={i}><input type="checkbox" checked={prefs.boletoHours.includes(i)} onChange={()=>toggle("boletoHours",i)}/> {String(i).padStart(2,"0")}h</label>)}</div><small>O agendamento pode ocorrer dentro da hora selecionada.</small></div>
       <div><strong>Antecedência</strong><div style={{display:"flex",gap:10,flexWrap:"wrap"}}>{[1,2,3,5,7,10,15,30].map(n=><label key={n}><input type="checkbox" checked={prefs.boletoLead.includes(n)} onChange={()=>toggle("boletoLead",n)}/> {n} dias</label>)}</div><small>Inclui títulos até o maior prazo selecionado.</small></div>
       <label><input type="checkbox" checked={prefs.boletoOverdue} onChange={e=>change("boletoOverdue",e.target.checked)}/> Incluir atrasados 🔴</label>
       <label><input type="checkbox" checked={prefs.boletoToday} onChange={e=>change("boletoToday",e.target.checked)}/> Incluir vencimento de hoje 🟡</label>
       <label><input type="checkbox" checked={prefs.boletoDetails} onChange={e=>change("boletoDetails",e.target.checked)}/> Mostrar nomes e valores na notificação</label>
      </div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:12}}>
       <button className="primary-button" disabled={busy||!enabled} onClick={()=>void action("save")}>Salvar configuração de boletos</button>
       <button disabled={busy||!ready} onClick={()=>void testAll("boleto")}>🔔 Testar notificação de boleto</button>
       <button disabled={busy||!ready} onClick={()=>void realBoletos()}>Enviar boletos reais agora</button>
      </div>
      <p><a href="/agente?conversa=" onClick={e=>{e.preventDefault();window.location.href="/agente?pasta=boletos";}}>Abrir pasta Boleto</a></p>
    </div>
    <div className="settings-card">
      <h4>Tipos de alerta</h4>
      <div style={{display:"grid",gap:14}}>
        <label><input type="checkbox" checked={prefs.daily} onChange={e=>change("daily",e.target.checked)}/> Resumo financeiro diário</label>
        <label><input type="checkbox" checked={prefs.lowBalance} onChange={e=>change("lowBalance",e.target.checked)}/> Avisar sobre saldo baixo</label>
        {prefs.lowBalance && <label>Limite por conta (R$) <input type="number" min="0" step="0.01" value={prefs.threshold} onChange={e=>change("threshold",e.target.value)}/></label>}
        <label><input type="checkbox" checked={prefs.showAmounts} onChange={e=>change("showAmounts",e.target.checked)}/> Mostrar nomes e valores na tela bloqueada</label>
        <small>Desativado, o aviso mostra apenas a quantidade de contas ou a indicação de saldo baixo. Ative para exibir valores e detalhes financeiros.</small>
      </div>
      {enabled && <button type="button" className="primary-button" disabled={busy} style={{marginTop:14}} onClick={()=>action("save")}>Salvar preferências</button>}
    </div>
    <CashSoundSettings />
    {notice && <p role="status" className="field-hint">{notice}</p>}
  </div>;
}
