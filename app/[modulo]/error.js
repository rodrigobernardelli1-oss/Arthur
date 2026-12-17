"use client";
export default function ModuleError({ reset }) {
  return <main style={{padding:24}}><h2>Não foi possível abrir este módulo</h2><p>Tente recarregar a página. Se o problema continuar, informe o suporte do Arthur.</p><button type="button" onClick={reset}>Tentar novamente</button></main>;
}
