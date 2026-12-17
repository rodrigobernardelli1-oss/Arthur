"use client";
import Shell from "../../components/Shell";
import { RegistrosSetor } from "../../components/AcoesArthur";
import Tabela from "../../components/Tabela";
export default function Compras() {
  return (
    <Shell titulo="Compras e Estoque" sub="Cordões e gorgurões por OS. Cor em branco fica em branco: nunca preencher por dedução.">
      <RegistrosSetor setor="compras" />
      <Tabela tabela="compras_cordoes" ordem="os_normalizada"
        colunas={[["os_normalizada", "OS"], ["cliente", "Cliente"], ["material", "Material"], ["cor", "Cor"], ["quantidade", "Qtd"], ["status", "Status"], ["observacoes", "Observações"], ["fonte_arquivo", "Origem"]]} />
    </Shell>
  );
}

