"use client";
import { useEffect, useState } from "react";
import { cashSoundEnabled, setCashSound, selectedCashSound, setCashSoundChoice, unlockCashSound, playCashSound } from "../lib/cash-sound";
export default function CashSoundSettings() {
  const [enabled,setEnabled]=useState(false),[choice,setChoice]=useState("1"),[message,setMessage]=useState("");
  useEffect(()=>{setEnabled(cashSoundEnabled());setChoice(selectedCashSound());},[]);
  async function change(value) {
    setEnabled(value);setCashSound(value);setMessage("");
    if (value && !(await unlockCashSound())) setMessage("O navegador não liberou o áudio neste aparelho.");
  }
  function select(id) {
    setChoice(id);setCashSoundChoice(id);setMessage("Som "+id+" selecionado.");
    if (enabled) void unlockCashSound(id);
  }
  async function preview(id) {
    const unlocked=await unlockCashSound(id);
    if (unlocked && playCashSound(id)) setMessage("Reproduzindo som "+id+".");
    else setMessage("Não foi possível reproduzir o som neste navegador.");
  }
  return <div className="settings-card">
    <h4>🔊 Som de caixa registradora</h4>
    <label><input type="checkbox" checked={enabled} onChange={e=>void change(e.target.checked)}/> Tocar som no Arthur aberto</label>
    <fieldset style={{border:0,padding:0,margin:"12px 0"}}>
      <legend>Escolha o som</legend>
      {["1","2"].map(id=><div key={id} style={{display:"flex",alignItems:"center",gap:12,marginTop:8}}>
        <label><input type="radio" name="cash-sound" value={id} checked={choice===id} onChange={()=>select(id)}/> Som {id}</label>
        <button type="button" onClick={()=>void preview(id)}>▶ Ouvir som {id}</button>
      </div>)}
    </fieldset>
    <p className="field-hint">A escolha fica salva neste aparelho. No iPhone, toque em Ouvir para testar o áudio e liberar sua reprodução com o Arthur aberto. Com o app fechado, o iOS controla o som da notificação. Para usar este MP3 em segundo plano seria necessário um app nativo com notificações próprias.</p>
    {message && <p role="status">{message}</p>}
  </div>;
}
