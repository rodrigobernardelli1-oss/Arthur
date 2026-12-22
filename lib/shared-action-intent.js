// Apenas ordens explícitas autorizam gravação automática. Perguntas e hipóteses
// continuam no fluxo de consulta ou de proposta.
export function explicitActionRequest(message) {
  const s=String(message||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
  if (/^(?:e se|se |talvez|simule|simular|como |qual |quais |quanto |mostre|consulte|verifique|confira)\b/.test(s)) return false;
  return /^(?:(?:por favor|arthur)[,\s]+)?(?:pode\s+|quero\s+que\s+(?:voce\s+)?)?(?:lance|lancar|lançar|registre|registrar|cadastre|cadastrar|adicione|adicionar|anote|anotar|atualize|atualizar|corrija|corrigir|integre|integrar|baixe|baixar|de\s+baixa|dar\s+baixa|marque\s+como\s+(?:pago|recebido|quitado))\b/.test(s);
}
