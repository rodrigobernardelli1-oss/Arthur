"use client";

import { useEffect, useState } from "react";
import Shell from "../../components/Shell";
import PushSettings from "../../components/PushSettings";
import { supabase } from "../../lib/supabase";

const SECTIONS = [
  ["perfil", "🔐", "Perfil e segurança"],
  ["aparencia", "◐", "Aparência"],
  ["notificacoes", "🔔", "Notificações"],
  ["conhecimento", "▤", "Base de conhecimento"],
  ["modulos", "⊞", "Módulos"],
  ["sincronizacao", "↻", "Sincronizar dados com o banco"],
  ["integracoes", "↗", "Integrações e IA"],
  ["atualizacoes", "◉", "Atualizações"]
];
const EMOJIS = ["📁", "💲", "🏭", "🚚", "📦", "🤝", "📊", "🎨", "🧾", "🛠️", "👥", "📈"];
const VERSION = "3.1.0";

function Brand({ name }) {
  if (name === "GitHub") return <span className="brand-icon github-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 .8a11.2 11.2 0 0 0-3.54 21.83c.56.1.77-.24.77-.54v-2.1c-3.14.68-3.8-1.33-3.8-1.33-.51-1.3-1.25-1.65-1.25-1.65-1.02-.7.08-.69.08-.69 1.12.08 1.71 1.15 1.71 1.15 1 .1.7 2.05 3.3 1.55.1-.73.4-1.24.72-1.52-2.5-.28-5.12-1.25-5.12-5.55 0-1.22.43-2.22 1.15-3-.12-.28-.5-1.42.11-2.96 0 0 .94-.3 3.08 1.15a10.7 10.7 0 0 1 5.6 0c2.14-1.45 3.08-1.15 3.08-1.15.61 1.54.23 2.68.11 2.96.72.78 1.15 1.78 1.15 3 0 4.31-2.63 5.27-5.14 5.55.4.34.76 1.02.76 2.05v3.04c0 .3.2.65.78.54A11.2 11.2 0 0 0 12 .8Z"/></svg></span>;
  if (name === "Supabase") return <span className="brand-icon supabase-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M13.3 2.6 4 14.2c-.5.7 0 1.7.9 1.7h6.2l-.4 5.4c-.1 1 1.1 1.5 1.7.7L21 10.4c.5-.7 0-1.7-.9-1.7h-6.2l1.1-5.2c.2-1-1.1-1.7-1.7-.9Z"/></svg></span>;
  if (name === "Vercel") return <span className="brand-icon vercel-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3 23 21H1L12 3Z"/></svg></span>;
  return <span className="brand-icon gpt-icon" aria-hidden="true">✳</span>;
}

export default function Configuracoes() {
  const [section, setSection] = useState("perfil");
  const [email, setEmail] = useState("");
  const [theme, setTheme] = useState("dark");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [knowledgeTitle, setKnowledgeTitle] = useState("");
  const [knowledgeModule, setKnowledgeModule] = useState("Conhecimento geral");
  const [knowledgeContent, setKnowledgeContent] = useState("");
  const [knowledgeFile, setKnowledgeFile] = useState("");
  const [knowledgeRows, setKnowledgeRows] = useState([]);
  const [customModules, setCustomModules] = useState([]);
  const [moduleName, setModuleName] = useState("");
  const [moduleIcon, setModuleIcon] = useState("📁");
  const [updates, setUpdates] = useState([]);
  const [aiStatus, setAiStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [knowledgeError, setKnowledgeError] = useState("");
  const [modulesError, setModulesError] = useState("");
  const [updatesError, setUpdatesError] = useState("");
  const [hasUnreadUpdates, setHasUnreadUpdates] = useState(false);

  useEffect(() => {
    const requested=new URLSearchParams(window.location.search).get("secao");
    if(SECTIONS.some(([id])=>id===requested))setSection(requested);
    const saved = window.localStorage.getItem("arthur-theme");
    const initial = saved === "light" ? "light" : "dark";
    setTheme(initial);
    document.documentElement.dataset.theme = initial;
    const readState = window.localStorage.getItem("arthur-update-read-version") || "";
    setHasUnreadUpdates(readState !== VERSION);

    (async () => {
      setLoading(true);
      const { data: userData } = await supabase.auth.getUser();
      setEmail(userData?.user?.email || "");
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (token) {
        try {
          const response = await fetch("/api/configuracoes/status", { headers: { Authorization: "Bearer " + token } });
          if (response.ok) setAiStatus(await response.json());
        } catch {}
      }
      await Promise.all([loadKnowledge(), loadModules(), loadUpdates()]);
      setLoading(false);
    })();
  }, []);

  async function loadKnowledge() {
    const { data, error: loadError } = await supabase.from("arthur_base_conhecimento")
      .select("id,titulo,modulo,arquivo_nome,criado_em,ativo").order("criado_em", { ascending: false }).limit(50);
    if (loadError) { setKnowledgeError("Execute a migração 05 do Arthur no Supabase para habilitar esta área."); return; }
    setKnowledgeError("");
    setKnowledgeRows(data || []);
  }

  async function loadModules() {
    const { data, error: loadError } = await supabase.from("arthur_modulos")
      .select("id,nome,icone,criado_em").order("nome").limit(100);
    if (loadError) { setModulesError("Execute a migração 05 do Arthur no Supabase para habilitar módulos personalizados."); return; }
    setModulesError("");
    setCustomModules(data || []);
  }

  async function loadUpdates() {
    const { data, error: loadError } = await supabase.from("arthur_avisos_sistema")
      .select("id,versao,titulo,mensagem,nivel,criado_em").eq("ativo", true).order("criado_em", { ascending: false }).limit(50);
    if (loadError) { setUpdatesError("Execute a migração 05 do Arthur no Supabase para carregar os avisos."); return; }
    setUpdatesError("");
    setUpdates(data || []);
  }

  function changeTheme(next) {
    setTheme(next);
    window.localStorage.setItem("arthur-theme", next);
    document.documentElement.dataset.theme = next;
  }

  async function changePassword(event) {
    event.preventDefault(); setNotice(""); setError("");
    if (password.length < 8) { setError("Use uma senha com pelo menos 8 caracteres."); return; }
    if (password !== confirmPassword) { setError("As senhas não conferem."); return; }
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) { setError("Não consegui alterar a senha: " + updateError.message); return; }
    setPassword(""); setConfirmPassword("");
    setNotice("Senha alterada com sucesso.");
  }

  async function selectKnowledgeFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(""); setNotice("");
    if (file.size > 2 * 1024 * 1024) { setError("O arquivo de texto pode ter até 2 MB."); event.target.value = ""; return; }
    try {
      const text = await file.text();
      if (!text.trim()) throw new Error("O arquivo está vazio.");
      if (text.length > 60000) throw new Error("O conteúdo pode ter até 60.000 caracteres.");
      if (file.name.toLowerCase().endsWith(".json")) JSON.parse(text);
      setKnowledgeTitle((old) => old || file.name.replace(/\.[^.]+$/, ""));
      setKnowledgeContent(text);
      setKnowledgeFile(file.name);
    } catch (readError) {
      setError(readError instanceof SyntaxError ? "O arquivo JSON não está válido." : readError.message || "Não consegui ler este arquivo.");
    }
    event.target.value = "";
  }

  async function saveKnowledge(event) {
    event.preventDefault(); setNotice(""); setError("");
    const title = knowledgeTitle.trim();
    const content = knowledgeContent.trim();
    if (!title || !content) { setError("Informe um título e o conteúdo a salvar."); return; }
    if (content.length > 60000) { setError("O conteúdo pode ter até 60.000 caracteres."); return; }
    setBusy(true);
    const { data: userData } = await supabase.auth.getUser();
    const row = {
      empresa_id: "MEGA_SUL",
      titulo: title,
      modulo: knowledgeModule,
      arquivo_nome: knowledgeFile || null,
      conteudo: content,
      search_text: [title, knowledgeModule, knowledgeFile, content].filter(Boolean).join("\n"),
      criado_por: userData?.user?.id || null
    };
    const { error: saveError } = await supabase.from("arthur_base_conhecimento").insert(row);
    setBusy(false);
    if (saveError) { setError("Não consegui salvar na base de conhecimento. Confira a migração 05 do Supabase. " + saveError.message); return; }
    setKnowledgeTitle(""); setKnowledgeContent(""); setKnowledgeFile("");
    setNotice("Informação salva no banco compartilhado e disponível para consulta pelo Arthur.");
    await loadKnowledge();
  }

  async function addModule(event) {
    event.preventDefault(); setNotice(""); setError("");
    const name = moduleName.trim();
    if (name.length < 2) { setError("O nome do módulo precisa ter pelo menos 2 caracteres."); return; }
    setBusy(true);
    const { error: saveError } = await supabase.from("arthur_modulos").insert({
      empresa_id: "MEGA_SUL", nome: name, icone: moduleIcon
    });
    setBusy(false);
    if (saveError) { setError(saveError.code === "23505" ? "Já existe um módulo com esse nome." : "Não consegui criar o módulo. Confira a migração 05 do Supabase."); return; }
    setModuleName(""); setNotice("Módulo criado. Ele aparecerá como uma nova pasta na área do Agente Arthur.");
    await loadModules();
  }

  async function archiveKnowledge(id) {
    setNotice(""); setError("");
    const row = knowledgeRows.find((item) => item.id === id);
    const { error: saveError } = await supabase.from("arthur_base_conhecimento").update({ ativo: !row?.ativo }).eq("id", id);
    if (saveError) { setError("Não consegui atualizar o item da base de conhecimento."); return; }
    await loadKnowledge();
  }

  function markUpdatesRead() {
    window.localStorage.setItem("arthur-update-read-version", VERSION);
    setHasUnreadUpdates(false);
  }

  const configuredProviders = aiStatus?.providers || {};
  const integrationLinks = [
    { name: "GitHub", description: "Código-fonte do Arthur", href: "https://github.com/rodrigobernardelli1-oss/Arthur" },
    { name: "Supabase", description: "Banco de dados e autenticação", href: "https://supabase.com/dashboard/projects" },
    { name: "Vercel", description: "Deploy e variáveis de ambiente", href: "https://vercel.com/rodrigobernardelli1-9591s-projects/arthur" },
    { name: "ChatGPT", description: "Abrir o ChatGPT", href: "https://chatgpt.com/" }
  ];

  return (
    <Shell titulo="Configurações" sub="Preferências, segurança, dados e integrações do Arthur.">
      <p><a href="/configuracoes/financeiro-total">Reunir históricos no Financeiro Total →</a> · <a href="/configuracoes/backups-financeiro">Importar backups financeiros</a></p>
      <div className="settings-page">
        <aside className="settings-nav" aria-label="Seções de configurações">
          {SECTIONS.map(([id, icon, label]) => <button type="button" key={id} className={section === id ? "active" : ""} onClick={() => { setSection(id); setNotice(""); setError(""); if (id === "atualizacoes") markUpdatesRead(); }}>
            <span>{icon}</span>{label}{id === "atualizacoes" && hasUnreadUpdates ? <i>novo</i> : null}
          </button>)}
        </aside>
        <section className="settings-content">
          {notice ? <div className="settings-alert success">{notice}</div> : null}
          {error ? <div className="settings-alert error">{error}</div> : null}
          {loading ? <div className="settings-empty">Carregando configurações…</div> : null}

          {!loading && section === "notificacoes" ? <PushSettings /> : null}
          {!loading && section === "perfil" ? <div className="settings-section">
            <div className="section-heading"><span className="section-symbol">01</span><div><h3>Perfil e segurança</h3><p>Gerencie o acesso à sua conta.</p></div></div>
            <div className="settings-card">
              <label className="field-label">Conta conectada</label><div className="account-value">{email || "Conta Arthur"}</div>
              <p className="field-hint">A troca de senha será aplicada à sua conta atual no Supabase Auth.</p>
            </div>
            <form className="settings-card" onSubmit={changePassword}>
              <h4>Alterar senha</h4><p className="field-hint">Escolha uma senha nova com pelo menos 8 caracteres.</p>
              <div className="form-grid">
                <label>Nova senha<input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required /></label>
                <label>Confirmar nova senha<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={8} required /></label>
              </div>
              <button className="primary-button" type="submit" disabled={busy}>{busy ? "Salvando…" : "Atualizar senha"}</button>
            </form>
          </div> : null}

          {!loading && section === "aparencia" ? <div className="settings-section">
            <div className="section-heading"><span className="section-symbol">02</span><div><h3>Aparência</h3><p>Escolha como o Arthur aparece neste navegador.</p></div></div>
            <div className="theme-options">
              <button type="button" className={"theme-card " + (theme === "dark" ? "selected" : "")} onClick={() => changeTheme("dark")}><span className="theme-preview dark-preview"><i></i><b></b><em></em></span><strong>Modo escuro</strong><small>Fundo escuro e contraste suave.</small><span className="radio-mark"></span></button>
              <button type="button" className={"theme-card " + (theme === "light" ? "selected" : "")} onClick={() => changeTheme("light")}><span className="theme-preview light-preview"><i></i><b></b><em></em></span><strong>Modo claro</strong><small>Fundo claro para ambientes iluminados.</small><span className="radio-mark"></span></button>
            </div>
            <p className="field-hint">A preferência fica salva neste navegador.</p>
          </div> : null}

          {!loading && section === "conhecimento" ? <div className="settings-section">
            <div className="section-heading"><span className="section-symbol">03</span><div><h3>Base de conhecimento</h3><p>Adicione informações pesquisáveis pelo Arthur em todas as pastas.</p></div></div>
            <div className="settings-card knowledge-note"><strong>Conversas do ChatGPT</strong><p>Importe informações dos chats de Financeiro, Produção e OS, e Logística e Veículos.</p><a className="subtle-button" href="/configuracoes/importar-chatgpt">Importar conversas</a></div>
            <div className="settings-card knowledge-note"><strong>Como funciona</strong><p>Os dados são salvos no Supabase e o Arthur poderá encontrá-los em novas conversas. Aceita TXT, Markdown, CSV e JSON. O conteúdo do arquivo é armazenado como texto pesquisável.</p></div>
            <form className="settings-card" onSubmit={saveKnowledge}>
              <div className="form-grid">
                <label>Título<input value={knowledgeTitle} onChange={(event) => setKnowledgeTitle(event.target.value)} maxLength={160} placeholder="Ex.: Regra de prazo da Vest Prado" required /></label>
                <label>Pasta relacionada<select value={knowledgeModule} onChange={(event) => setKnowledgeModule(event.target.value)}><option>Conhecimento geral</option>{["💲 Financeiro","🏭 Produção e OS","🚚 Logística e Veículos","📦 Compras e Estoque","🤝 Comercial e Clientes","📊 Auditoria e Balanços","🎨 Conferência de Artes",...customModules.map((item)=>item.icone+" "+item.nome)].map((item)=><option key={item}>{item}</option>)}</select></label>
              </div>
              <label className="upload-button">↑ Selecionar arquivo de texto<input type="file" accept=".txt,.md,.csv,.json,text/plain,text/markdown,text/csv,application/json" onChange={selectKnowledgeFile} /></label>
              {knowledgeFile ? <span className="selected-file">Arquivo carregado: {knowledgeFile}</span> : null}
              <label className="content-label">Conteúdo<textarea value={knowledgeContent} onChange={(event) => setKnowledgeContent(event.target.value)} maxLength={60000} rows={9} placeholder="Cole aqui as regras, informações ou observações que o Arthur deve conseguir pesquisar." /></label>
              <div className="knowledge-footer"><span>{knowledgeContent.length.toLocaleString("pt-BR")} / 60.000 caracteres · até 2 MB por arquivo</span><button className="primary-button" type="submit" disabled={busy || !knowledgeContent.trim()}>{busy ? "Salvando…" : "Salvar no banco"}</button></div>
            </form>
            <div className="settings-card">
              <div className="card-title-row"><div><h4>Itens salvos</h4><p className="field-hint">Arquivar desativa o item sem apagar o histórico.</p></div><button type="button" className="subtle-button" onClick={loadKnowledge}>Atualizar lista</button></div>
              {knowledgeError ? <p className="inline-error">{knowledgeError}</p> : knowledgeRows.length ? <div className="saved-list">{knowledgeRows.map((item)=><div className={"saved-item "+(!item.ativo?"inactive":"")} key={item.id}><div><strong>{item.titulo}</strong><small>{item.modulo}{item.arquivo_nome?" · "+item.arquivo_nome:""} · {new Date(item.criado_em).toLocaleDateString("pt-BR")}</small></div><button type="button" className="subtle-button" onClick={()=>archiveKnowledge(item.id)}>{item.ativo?"Arquivar":"Reativar"}</button></div>)}</div> : <div className="settings-empty">Nenhum item enviado ainda.</div>}
            </div>
          </div> : null}

          {!loading && section === "modulos" ? <div className="settings-section">
            <div className="section-heading"><span className="section-symbol">04</span><div><h3>Módulos personalizados</h3><p>Crie novas pastas de trabalho para organizar chats do Arthur.</p></div></div>
            <div className="settings-card knowledge-note"><strong>Organização do agente</strong><p>O novo módulo aparece como pasta nos chats do Arthur. Ele não cria uma tela operacional automática; para consultar tabelas específicas, o módulo precisa ser conectado à sua base.</p></div>
            <form className="settings-card module-form" onSubmit={addModule}>
              <label>Ícone<select value={moduleIcon} onChange={(event)=>setModuleIcon(event.target.value)}>{EMOJIS.map((icon)=><option key={icon}>{icon}</option>)}</select></label>
              <label>Nome do módulo<input value={moduleName} onChange={(event)=>setModuleName(event.target.value)} maxLength={40} placeholder="Ex.: Qualidade" required /></label>
              <button className="primary-button" type="submit" disabled={busy}>{busy?"Criando…":"Adicionar módulo"}</button>
            </form>
            <div className="settings-card">
              <div className="card-title-row"><h4>Módulos criados</h4><button type="button" className="subtle-button" onClick={loadModules}>Atualizar lista</button></div>
              {modulesError ? <p className="inline-error">{modulesError}</p> : customModules.length ? <div className="module-list">{customModules.map((item)=><div key={item.id}><span>{item.icone}</span><strong>{item.nome}</strong><small>Pasta de conversas do Agente Arthur</small></div>)}</div> : <div className="settings-empty">Você ainda não criou módulos personalizados.</div>}
            </div>
          </div> : null}

          {!loading && section === "sincronizacao" ? <div className="settings-section"><div className="settings-card"><h3>Atualizar banco de dados</h3><p>Importe históricos do ChatGPT e relatórios financeiros, com verificação de duplicatas.</p><a className="primary-button" href="/configuracoes/atualizar-banco">Atualizar banco de dados</a><p><a href="/configuracoes/vincular-chats">Chats vinculados do Arthur 3.0</a></p><p><a href="/configuracoes/sincronizacao">Criar cópia dos dados do Arthur</a></p></div></div> : null}

          {!loading && section === "integracoes" ? <div className="settings-section">
            <div className="section-heading"><span className="section-symbol">05</span><div><h3>Integrações e IA</h3><p>Acesse os painéis do projeto e confira a configuração dos provedores.</p></div></div>
            <div className="integration-grid">{integrationLinks.map((item)=><a className="integration-card" key={item.name} href={item.href} target="_blank" rel="noreferrer"><Brand name={item.name}/><span><strong>{item.name}</strong><small>{item.description}</small></span><b aria-hidden="true">↗</b></a>)}</div>
            <div className="settings-card">
              <div className="card-title-row"><div><h4>Provedores de IA</h4><p className="field-hint">O Arthur alterna entre chaves configuradas conforme a disponibilidade.</p></div><button type="button" className="subtle-button" onClick={async()=>{const {data}=await supabase.auth.getSession();const response=await fetch("/api/configuracoes/status",{headers:{Authorization:"Bearer "+(data?.session?.access_token||"")}});if(response.ok)setAiStatus(await response.json());}}>Verificar novamente</button></div>
              <div className="provider-list">
                <div><span><strong>Google Gemini</strong><small>Primário e chaves de reserva</small></span><b className={configuredProviders.gemini?.configured?"provider-ok":"provider-off"}>{configuredProviders.gemini?.configured?"Configurado ("+configuredProviders.gemini.keyCount+" chave(s))":"Não configurado"}</b></div>
                <div><span><strong>OpenAI</strong><small>Provedor alternativo, se houver chave</small></span><b className={configuredProviders.openai?.configured?"provider-ok":"provider-off"}>{configuredProviders.openai?.configured?"Configurado ("+configuredProviders.openai.keyCount+" chave(s))":"Não configurado"}</b></div>
                <div><span><strong>Vercel AI Gateway</strong><small>Uso pago opcional</small></span><b className={configuredProviders.vercelGateway?.configured?"provider-ok":"provider-off"}>{configuredProviders.vercelGateway?.configured?"Ativo":"Desativado"}</b></div>
              </div>
              <div className="credit-note"><strong>Créditos restantes</strong><span>Não disponíveis por esta aplicação. Consulte a cobrança no painel do provedor; o Arthur não mostra um saldo estimado como se fosse saldo real.</span></div>
            </div>
          </div> : null}

          {!loading && section === "atualizacoes" ? <div className="settings-section">
            <div className="section-heading"><span className="section-symbol">06</span><div><h3>Atualizações do sistema</h3><p>Avisos e melhorias publicadas para o Arthur.</p></div></div>
            <div className="version-card"><span>VERSÃO ATUAL</span><strong>Arthur {VERSION}</strong><small>Esta página consultará novos avisos do sistema no Supabase.</small></div>
            {updatesError ? <p className="inline-error">{updatesError}</p> : updates.length ? <div className="update-list">{updates.map((item)=><article className={"update-card level-"+item.nivel} key={item.id}><div><span className="update-version">VERSÃO {item.versao}</span><time>{new Date(item.criado_em).toLocaleDateString("pt-BR")}</time></div><h4>{item.titulo}</h4><p>{item.mensagem}</p></article>)}</div> : <div className="settings-card settings-empty">Nenhum aviso de atualização publicado.</div>}
          </div> : null}
        </section>
      </div>
      <style jsx>{`
        .settings-page{display:grid;grid-template-columns:220px minmax(0,1fr);gap:20px;align-items:start;max-width:1250px}
        .settings-nav{position:sticky;top:18px;display:flex;flex-direction:column;gap:4px;padding:8px;border:1px solid var(--border);border-radius:13px;background:var(--panel)}
        .settings-nav button{display:flex;align-items:center;gap:10px;text-align:left;border:0;border-radius:8px;background:transparent;color:var(--muted);padding:10px 11px;cursor:pointer;font-size:12.5px}
        .settings-nav button>span{width:18px;text-align:center;font-size:15px}
        .settings-nav button:hover,.settings-nav button.active{background:var(--panel-soft);color:var(--text)}
        .settings-nav i{margin-left:auto;border-radius:999px;background:#263d32;color:#a3e3bb;padding:2px 7px;font-size:9px;font-style:normal}
        .settings-content{min-width:0}
        .settings-section{display:flex;flex-direction:column;gap:13px}
        .section-heading{display:flex;align-items:center;gap:12px;margin:2px 0 3px}
        .section-symbol{display:grid;place-items:center;width:34px;height:34px;border:1px solid var(--border);border-radius:10px;color:var(--muted);font-size:10px}
        .section-heading h3{margin:0;font-size:17px;font-weight:620;letter-spacing:-.02em}
        .section-heading p,.field-hint{margin:3px 0 0;color:var(--muted);font-size:11.5px;line-height:1.5}
        .settings-card{padding:16px;border:1px solid var(--border);border-radius:12px;background:var(--panel)}
        .settings-card h4{margin:0 0 5px;font-size:13px;font-weight:600}
        .field-label{display:block;color:var(--muted);font-size:11px;margin-bottom:6px}
        .account-value{font-size:13px;font-weight:550}
        .form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
        .form-grid label,.module-form label{display:flex;flex-direction:column;gap:6px;color:var(--muted);font-size:11.5px}
        .form-grid input,.form-grid select,.module-form input,.module-form select{width:100%;min-height:38px}
        .primary-button,.subtle-button{border:1px solid #3a3c44;border-radius:8px;padding:8px 12px;cursor:pointer;font-size:11.5px;transition:background .15s,border-color .15s}
        .primary-button{margin-top:13px;background:#e9e9ed;color:#17181b;border-color:#e9e9ed;font-weight:600}
        .primary-button:hover{background:#d6d6dc}
        .primary-button:disabled{opacity:.55;cursor:wait}
        .subtle-button{background:transparent;color:var(--muted)}
        .subtle-button:hover{background:var(--panel-soft);color:var(--text)}
        .theme-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
        .theme-card{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:7px;padding:12px;background:var(--panel);color:var(--text);border:1px solid var(--border);border-radius:12px;text-align:left;cursor:pointer}
        .theme-card.selected{border-color:#777a85;box-shadow:0 0 0 1px #777a8550}
        .theme-card strong{font-size:12px;font-weight:600}.theme-card small{color:var(--muted);font-size:10.5px}
        .theme-preview{height:100px;width:100%;border:1px solid var(--border);border-radius:8px;display:block;position:relative}
        .theme-preview i,.theme-preview b,.theme-preview em{position:absolute;display:block;border-radius:5px}
        .theme-preview i{left:8px;top:8px;bottom:8px;width:27%;background:#262831}
        .theme-preview b{left:34%;right:8px;top:13px;height:25px;background:#353740}
        .theme-preview em{left:34%;right:20%;top:47px;height:25px;background:#454751}
        .dark-preview{background:#111318}.light-preview{background:#f6f6f8}.light-preview i{background:#e5e6e9}.light-preview b{background:#dddfe3}.light-preview em{background:#e9eaed}
        .radio-mark{position:absolute;right:12px;bottom:15px;width:15px;height:15px;border:1px solid #777984;border-radius:50%}
        .theme-card.selected .radio-mark{border:4px solid #9da0aa}
        .knowledge-note{background:var(--panel-soft)}
        .knowledge-note strong{font-size:11.5px}.knowledge-note p{margin:5px 0 0;color:var(--muted);font-size:11px;line-height:1.6}
        .upload-button{display:inline-flex;position:relative;overflow:hidden;margin-top:13px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:var(--panel-soft);color:var(--text);font-size:11.5px;cursor:pointer}
        .upload-button input{position:absolute;inset:0;opacity:0;cursor:pointer}
        .selected-file{margin-left:9px;color:var(--muted);font-size:10.5px}
        .content-label{display:block;margin-top:13px;color:var(--muted);font-size:11.5px}
        .content-label textarea{display:block;width:100%;margin-top:6px;resize:vertical;background:var(--panel-soft);color:var(--text);border:1px solid var(--border);border-radius:9px;padding:10px 12px;font:inherit;font-size:12px;line-height:1.6}
        .knowledge-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:8px;color:var(--muted);font-size:10.5px}
        .knowledge-footer .primary-button{margin:0}
        .card-title-row{display:flex;justify-content:space-between;align-items:center;gap:12px}.card-title-row h4{margin:0}
        .saved-list{display:flex;flex-direction:column;margin-top:9px}.saved-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid var(--border)}
        .saved-item>div{min-width:0}.saved-item strong{display:block;font-size:11.5px}.saved-item small{display:block;margin-top:3px;color:var(--muted);font-size:10px;overflow-wrap:anywhere}
        .saved-item.inactive{opacity:.55}
        .module-form{display:grid;grid-template-columns:80px minmax(140px,1fr) auto;gap:10px;align-items:end}
        .module-form .primary-button{margin:0;min-height:38px}
        .module-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px}
        .module-list>div{display:grid;grid-template-columns:28px 1fr;align-items:center;padding:10px;border:1px solid var(--border);border-radius:9px}
        .module-list>div>span{grid-row:span 2;font-size:17px}.module-list strong{font-size:11px}.module-list small{color:var(--muted);font-size:9.5px}
        .integration-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
        .integration-card{display:flex;align-items:center;gap:11px;min-height:68px;padding:11px;border:1px solid var(--border);border-radius:11px;background:var(--panel);transition:border-color .15s,transform .15s}
        .integration-card:hover{border-color:#555862;transform:translateY(-1px)}
        .integration-card>span:nth-child(2){display:flex;flex:1;flex-direction:column;gap:3px;min-width:0}
        .integration-card strong{font-size:11.5px;font-weight:600}.integration-card small{color:var(--muted);font-size:10px}
        .integration-card>b{color:var(--muted);font-size:14px}
        .brand-icon{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:var(--panel-soft);color:var(--text);flex:none}
        .brand-icon svg{width:19px;height:19px;fill:currentColor}.supabase-icon{color:#55d89c}.vercel-icon svg{width:16px}.gpt-icon{color:#76d5bc;font-size:20px}
        .provider-list{display:flex;flex-direction:column;margin-top:9px}
        .provider-list>div{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid var(--border)}
        .provider-list span{display:flex;flex-direction:column;gap:2px}.provider-list strong{font-size:11px;font-weight:600}.provider-list small{font-size:10px;color:var(--muted)}
        .provider-list b{font-size:10px;font-weight:550;text-align:right}.provider-ok{color:#72d1a4}.provider-off{color:#a0a0a8}
        .credit-note{display:flex;flex-direction:column;gap:4px;margin-top:10px;padding:11px;border:1px solid var(--border);border-radius:9px;background:var(--panel-soft)}
        .credit-note strong{font-size:10.5px}.credit-note span{color:var(--muted);font-size:10.5px;line-height:1.5}
        .version-card{display:flex;flex-direction:column;gap:5px;padding:15px;border:1px solid var(--border);border-radius:12px;background:linear-gradient(120deg,var(--panel-soft),var(--panel))}
        .version-card span,.update-version{font-size:9px;letter-spacing:.1em;color:var(--muted);font-weight:650}
        .version-card strong{font-size:16px}.version-card small{color:var(--muted);font-size:10.5px}
        .update-list{display:flex;flex-direction:column;gap:9px}
        .update-card{padding:14px;border:1px solid var(--border);border-left:3px solid #7a7d89;border-radius:10px;background:var(--panel)}
        .update-card.level-success{border-left-color:#55c78e}.update-card.level-warning{border-left-color:#e4b84f}
        .update-card>div{display:flex;justify-content:space-between;gap:10px}
        .update-card time{font-size:9px;color:var(--muted)}.update-card h4{margin:7px 0 4px;font-size:12px}.update-card p{margin:0;color:var(--muted);font-size:10.5px;line-height:1.6}
        .settings-alert{padding:10px 12px;margin-bottom:12px;border:1px solid var(--border);border-radius:9px;font-size:11.5px}
        .settings-alert.success{background:#17261f;color:#b6e5c6;border-color:#2a4d3a}
        .settings-alert.error,.inline-error{background:#2b1d1f;color:#f1b9b9;border-color:#553439}
        .inline-error{padding:9px;border:1px solid #553439;border-radius:8px;font-size:10.5px}
        .settings-empty{padding:16px;color:var(--muted);font-size:11px;text-align:center}
        @media(max-width:900px){.settings-page{grid-template-columns:190px minmax(0,1fr);gap:12px}}
        @media(max-width:680px){.settings-page{grid-template-columns:1fr}.settings-nav{position:static;flex-direction:row;overflow-x:auto}.settings-nav button{white-space:nowrap;flex:none}.settings-nav button>span{width:auto}.form-grid,.theme-options,.integration-grid,.module-list{grid-template-columns:1fr}.module-form{grid-template-columns:70px minmax(0,1fr)}.module-form .primary-button{grid-column:1/-1}.knowledge-footer{align-items:flex-start;flex-direction:column}.saved-item{align-items:flex-start}.provider-list>div{align-items:flex-start;flex-direction:column}.provider-list b{text-align:left}}
      `}</style>
    </Shell>
  );
}
