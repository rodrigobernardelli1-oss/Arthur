"use client";
import Shell from "../../components/Shell";
import { RegistrosSetor } from "../../components/AcoesArthur";
import Tabela from "../../components/Tabela";
export default function Producao() {
  return (
    <Shell titulo="Produção e OS" sub="OS em produção (exportação de 21/10/2026). Histórico, não é a situação de hoje.">
      <RegistrosSetor setor="producao" />
      <Tabela tabela="os_producao" somar="valor_aberto_numerico" vencido="previsao_data" ordem="previsao_data"
        colunas={[["os_normalizada", "OS"], ["cliente", "Cliente"], ["descricao", "Descrição"], ["posicao", "Posição"], ["previsao", "Previsão"], ["previsao_data", "Previsão (data)"], ["valor_os_numerico", "Valor OS"], ["valor_aberto_numerico", "Valor em aberto"], ["qtd_producao", "Qtd"]]} />
    </Shell>
  );
}

