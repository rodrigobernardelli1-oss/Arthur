// Som sintetizado no próprio aparelho. O navegador exige um gesto para liberar áudio.
let context;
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
    return context.state==="running";
  } catch { return false; }
}
export function playCashSound() {
  if (!context || context.state!=="running") return false;
  try {
    const t=context.currentTime;
    for (const [offset,freq,duration,volume] of [[0,750,.045,.08],[.055,1150,.07,.08],[.13,1550,.20,.06]]) {
      const osc=context.createOscillator(), gain=context.createGain();
      osc.type="sine";osc.frequency.setValueAtTime(freq,t+offset);
      gain.gain.setValueAtTime(.0001,t+offset);
      gain.gain.exponentialRampToValueAtTime(volume,t+offset+.008);
      gain.gain.exponentialRampToValueAtTime(.0001,t+offset+duration);
      osc.connect(gain);gain.connect(context.destination);
      osc.start(t+offset);osc.stop(t+offset+duration+.01);
      osc.onended=()=>{osc.disconnect();gain.disconnect();};
    }
    return true;
  } catch { return false; }
}
