"use client";
const flakes=Array.from({length:28},(_,i)=>({
  left:((i*37+11)%101)+"%",
  size:(3+(i*7)%9)+"px",
  duration:(15+(i*11)%19)+"s",
  delay:(-((i*13)%35))+"s",
  drift:((i%2?1:-1)*(12+(i*3)%35))+"px",
  opacity:0.22+(i%5)*0.085
}));
export function ChristmasAtmosphere(){
  return <div className="christmas-atmosphere" aria-hidden="true">
    <div className="christmas-snow">{flakes.map((f,i)=><span key={i} className="christmas-flake"
      style={{"--flake-x":f.left,"--flake-size":f.size,"--flake-duration":f.duration,"--flake-delay":f.delay,"--flake-drift":f.drift,"--flake-opacity":f.opacity}}>
      {i%3===0?<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M10 2v16M3 6l14 8M3 14l14-8M7 4l3 3 3-3M7 16l3-3 3 3"/></svg>:null}
    </span>)}</div>
  </div>;
}
export function ChristmasBrand(){
  return <span className="navigation-brand christmas-brand" aria-hidden="true">A
    <img className="christmas-hat" src="/gorro-natal.webp" alt="" width="256" height="234"/>
  </span>;
}
export function ChristmasToggle({enabled,onToggle}){
  const label=enabled?"Desativar modo Natal":"Ativar modo Natal";
  return <button type="button" className="christmas-toggle" title={label} aria-label={label} aria-pressed={enabled} onClick={onToggle}>
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 3 3-3M9 20l3-3 3 3M4 10l4-1-1-4M20 14l-4 1 1 4M4 14l4 1-1 4M20 10l-4-1 1-4"/>
    </svg>
  </button>;
}
