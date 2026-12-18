// Áudios de caixa registradora escolhidos nas configurações deste aparelho.
const sounds = {
  "1": "/sons/caixa-registradora.mp3",
  "2": "/sons/caixa-registradora-2.mp3"
};
let context;
const buffers = new Map();
const loading = new Map();
export function cashSoundEnabled() {
  try { return localStorage.getItem("arthur-cash-sound")==="on"; } catch { return false; }
}
export function setCashSound(enabled) {
  try { localStorage.setItem("arthur-cash-sound",enabled?"on":"off"); } catch {}
}
export function selectedCashSound() {
  try { const id=localStorage.getItem("arthur-cash-sound-choice"); return Object.hasOwn(sounds,id)?id:"1"; } catch { return "1"; }
}
export function setCashSoundChoice(id) {
  try { if (Object.hasOwn(sounds,id)) localStorage.setItem("arthur-cash-sound-choice",id); } catch {}
}
export async function unlockCashSound(id=selectedCashSound()) {
  const Audio=window.AudioContext||window.webkitAudioContext;
  if (!Audio || !Object.hasOwn(sounds,id)) return false;
  try {
    context ||= new Audio();
    if (context.state!=="running" && context.state!=="closed") await context.resume();
    if (context.state!=="running") return false;
    if (!buffers.has(id)) {
      if (!loading.has(id)) {
        const task=fetch(sounds[id]).then(r=>{
          if (!r.ok) throw new Error("Áudio indisponível");
          return r.arrayBuffer();
        }).then(bytes=>context.decodeAudioData(bytes)).then(decoded=>buffers.set(id,decoded))
          .finally(()=>loading.delete(id));
        loading.set(id,task);
      }
      await loading.get(id);
    }
    return buffers.has(id);
  } catch { return false; }
}
export function playCashSound(id=selectedCashSound()) {
  if (!context || context.state!=="running" || !buffers.has(id)) return false;
  try {
    const source=context.createBufferSource();
    source.buffer=buffers.get(id);
    source.connect(context.destination);
    source.onended=()=>source.disconnect();
    source.start();
    return true;
  } catch { return false; }
}
