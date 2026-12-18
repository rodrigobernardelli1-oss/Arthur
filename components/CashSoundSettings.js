"use client";
import { useEffect, useState } from "react";
import { cashSoundEnabled, setCashSound, unlockCashSound, playCashSound } from "../lib/cash-sound";
export default function CashSoundSettings() {
  const [enabled,setEnabled]=useState(false),[message,setMessage]=useState("");
  useEffect(()=>setEnabled(cashSoundEnabled()),[]);
  async function change(value) {
    setEnabled(value);setCashSound(value);setMessage("");
    if (value && !(await unlockCashSound())) setMessage("O navegador não liberou o áudio neste aparelho.");
  }
  async function preview() {
    const unlocked=await unlockCashSound();
    if (unlocked) {playCashSound();setMessage("Prévia reproduzida.");}
    else setMessage("Não foi possível reproduzir o som neste navegador.");
  }
  return <div className="settings-card">
    <h4>🔊 Som de caixa registradora</h4>
    <label><input type="checkbox" checked={enabled} onChange={e=>void change(e.target.checked)}/> Tocar som no Arthur aberto</label>
    <p className="field-hint">O som personalizado funciona com o Arthur aberto e ativo após uma interação. Com o app fechado, o som da notificação depende do sistema do celular.</p>
    <button type="button" onClick={preview}>▶ Ouvir prévia</button>
    {message && <p role="status">{message}</p>}
  </div>;
}
