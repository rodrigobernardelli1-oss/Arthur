// Reprodução do áudio de caixa registradora enviado por Rodrigo.
let context, buffer, loading;
export function cashSoundEnabled() {
  try { return localStorage.getItem("arthur-cash-sound")==="on"; } catch { return false; }
}
export function setCashSound(enabled) {
  try { localStorage.setItem("arthur-cash-sound",enabled?"on":"off"); } catch {}
}
export async function unlockCashSound() {
  const Audio=window.AudioContext||window.webkitAudioContext;
  if (!Audio) return false;
  try {
    context ||= new Audio();
    if (context.state==="suspended") await context.resume();
    if (context.state!=="running") return false;
    if (!buffer) {
      loading ||= fetch("/sons/caixa-registradora.mp3").then(r=>{
        if (!r.ok) throw new Error("Áudio indisponível");
        return r.arrayBuffer();
      }).then(bytes=>context.decodeAudioData(bytes)).then(decoded=>{buffer=decoded;}).finally(()=>{loading=null;});
      await loading;
    }
    return !!buffer;
  } catch { return false; }
}
export function playCashSound() {
  if (!context || context.state!=="running" || !buffer) return false;
  try {
    const source=context.createBufferSource();
    source.buffer=buffer;
    source.connect(context.destination);
    source.onended=()=>source.disconnect();
    source.start();
    return true;
  } catch { return false; }
}
