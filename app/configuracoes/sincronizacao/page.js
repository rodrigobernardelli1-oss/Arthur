"use client";
import { useState } from "react";
import Shell from "../../../components/Shell";
import PortableBackup from "../../../components/PortableBackup";
import { supabase } from "../../../lib/supabase";

const tables = [
  ["contas_receber_fotografias"], ["os_producao"], ["compras_cordoes"],
  ["contas_pagar"], ["retiradas"], ["financeiro_lancamentos"],
  ["v_arthur_saldo_caixa", "conta_bancaria"], ["arthur_memorias"],
  ["arthur_conferencias_arte"], ["arthur_base_conhecimento"],
  ["arthur_conversas"], ["arthur_mensagens"]
];

export default function Sincronizacao() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState([]);
  const [notice, setNotice] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  async function snapshot() {
    if (busy || !confirmed) return;
    setBusy(true); setStatus([]); setNotice("");
    const report = (line) => setStatus((old) => [...old, line]);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth?.user) throw new Error("Entre novamente no Arthur.");
      const user = auth.user.id;
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const { error: createError } = await supabase.from("arthur_conversas").insert({
        id, usuario_id: user, titulo: "Cópia do banco · " + new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }), pasta: "Sincronização"
      });
      if (createError) throw new Error(createError.message);
      let failures = 0;
      let sequence = 0;
      const chatIds = new Set();
      async function storePart(table, page, content) {
        for (let offset = 0; offset < content.length; offset += 24000) {
          const part = content.slice(offset, offset + 24000);
          const { error } = await supabase.from("arthur_mensagens").insert({
            conversa_id: id, usuario_id: user, request_id: "snapshot:" + id + ":" + sequence++,
            papel: "assistant", conteudo: JSON.stringify({ tipo: "copia_de_seguranca", tabela: table, pagina: page, inicio: offset, conteudo_json: part }),
            anexo: { origem: "snapshot", data: now, tabela: table }
          });
          if (error) throw new Error(error.message);
        }
      }
      for (const [table, sort = "id"] of tables) {
        let count = 0;
        try {
          for (let offset = 0; ; offset += 250) {
            let query = supabase.from(table).select("*").order(sort, { ascending: true }).range(offset, offset + 249);
            if (table === "arthur_conversas" || table === "arthur_mensagens") query = query.eq("usuario_id", user);
            const { data, error } = await query;
            if (error) throw new Error(error.message);
            let rows = data || [];
            if (table === "arthur_conversas") {
              rows = rows.filter((r) => r.pasta !== "Sincronização");
              rows.forEach((r) => chatIds.add(r.id));
            }
            if (table === "arthur_mensagens") rows = rows.filter((r) => chatIds.has(r.conversa_id));
            if (rows.length) await storePart(table, offset / 250, JSON.stringify(rows));
            count += rows.length;
            if (!data || data.length < 250) break;
          }
          report(table + " · " + count + " registros copiados");
        } catch (err) { failures++; report(table + " · cópia parcial ou indisponível: " + err.message); }
      }
      await storePart("manifesto", 0, JSON.stringify({ data: now, tabelas: tables.map(([name]) => name), falhas: failures, observacao: "Somente registros acessíveis à sessão. Arquivos binários e chats externos não incluídos." }));
      setNotice(failures ? "Cópia parcial. Confira os erros acima." : "Cópia concluída no banco privado do usuário.");
      setConfirmed(false);
    } catch (err) { setNotice("Não foi possível concluir: " + err.message); }
    finally { setBusy(false); }
  }

  return <Shell titulo="Sincronizar dados com o banco" sub="Cópia dos registros acessíveis nesta conta.">
    <PortableBackup />
    <div className="settings-section"><div className="settings-card">
      <a href="/configuracoes">Voltar às configurações</a>
      <p>A cópia é salva no Supabase em uma conversa privada identificada como Cópia do banco. Inclui tabelas disponíveis e seus chats do Arthur. Arquivos binários e conversas externas do ChatGPT ficam de fora.</p>
      <p>Esta operação não altera lançamentos. A cópia fica no mesmo banco e não substitui um backup externo.</p>
      <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={(e) => setConfirmed(e.target.checked)} /> Confirmo criar a cópia privada.</label>
      <button type="button" className="primary-button" disabled={busy || !confirmed} onClick={snapshot}>{busy ? "Copiando…" : "Sincronizar dados com o banco"}</button>
      <div role="status">{status.map((line, i) => <p key={i}>{line}</p>)}{notice && <p>{notice}</p>}</div>
    </div></div>
  </Shell>;
}
