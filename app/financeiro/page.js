"use client";
import DiagnosticoFinanceiro from "../../components/DiagnosticoFinanceiro";
import Shell from "../../components/Shell";
import Tabela from "../../components/Tabela";
import FinanceiroAtual from "../../components/FinanceiroAtual";
import ImportarPagamentos from "../../components/ImportarPagamentos";
import ImportarRecebiveis from "../../components/ImportarRecebiveis";

export default function Financeiro() {
  return (
    <Shell titulo="Financeiro" sub="Contas atuais e fotografias históricas do sistema, claramente separadas.">
      <p><a href="/financeiro/alertas">🔔 Ver contas para pagar e alertas</a></p>
      <DiagnosticoFinanceiro />
      <FinanceiroAtual />
      <ImportarPagamentos />
      <ImportarRecebiveis />
      <Tabela tabela="contas_receber_fotografias" foto="data_base_fonte" somar="valor_numerico" vencido="vencimento_data" ordem="vencimento_data"
        colunas={[["vencimento", "Vencimento"], ["vencimento_data", "Venc. (data)"], ["documento", "Documento"], ["emissao", "Emissão"], ["cliente", "Cliente"], ["valor_numerico", "Valor"], ["atraso_dias", "Atraso (dias, no relatório)"], ["conta_bancaria", "Conta"], ["fonte_arquivo", "Arquivo de origem"]]} />
    </Shell>
  );
}

