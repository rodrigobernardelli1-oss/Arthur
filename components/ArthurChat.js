"use client";
import ChatModelPicker from "./ChatModelPicker";
import SidebarToggle from "./SidebarToggle";
import {useDesktopSidebarCollapsed} from "../lib/sidebar-layout";
import ScanDownload from "./ScanDownload";
import {SlashPicker,CommandBadge} from "./SlashPicker";
import {COMMANDS,parseSlash,chatCommand,normalizeScan} from "../lib/slash-commands";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Shell from "./Shell";
import BuscarArthur from "./BuscarArthur";
import {BUSCA_PASTA} from "../lib/busca-arthur";
import {MessageTime,ThinkingClock,ThinkingStage} from "./ChatTiming";
import {elapsedSeconds} from "../lib/chat-tempos";
import { preLink } from "../lib/pre-lancamentos";
import { useChatOrganization, ChatActions, ChatPinMark, ChatOrganizationStyles } from "./ChatOrganization";
import { forgetLocalConversation } from "../lib/chat-organization";
import { AcaoContextual, RegistrosSetor } from "./AcoesArthur";
import ChatFind from "./ChatFind";
import AttachmentPreviews from "./AttachmentPreviews";
import ChatCreateMenu from "./ChatCreateMenu";
import { unzipSync } from "fflate";
import ResponseControls, { ResponseThinking } from "./ResponseControls";
import { loadResponseMeta, saveResponseMeta } from "../lib/response-interface";
import { supabase } from "../lib/supabase";
import { formatAnswerPresentation } from "../lib/answer-presentation";

function chatLoadError(error) {
  const code=String(error?.code || error?.status || "");
  const message=String(error?.message || "");
  if (["401","403","PGRST301","PGRST303"].includes(code) || /jwt|session|sessão|refresh token/i.test(message))
    return "Sua sessão expirou. Entre novamente no Arthur.";
  return "Não foi possível carregar suas conversas agora. Tente novamente.";
}

async function chatUserId() {
  let result=await supabase.auth.getUser();
  if (result.error || !result.data?.user) {
    if (/fetch|network|failed to load/i.test(result.error?.message || "")) throw result.error;
    const refreshed=await supabase.auth.refreshSession();
    if (refreshed.error && /fetch|network|failed to load/i.test(refreshed.error.message || "")) throw refreshed.error;
    if (!refreshed.error && refreshed.data?.session) result=await supabase.auth.getUser();
  }
  if (result.error || !result.data?.user) {
    const error=new Error("Sessão inválida"); error.code="401"; throw error;
  }
  return result.data.user.id;
}

const FOLDERS = ["💲 Financeiro", "🏭 Produção e OS", "🚚 Logística e Veículos", "📦 Compras e Estoque", "🤝 Comercial e Clientes", "📊 Auditoria e Balanços", "🎨 Conferência de Artes", "📥 Pré-lançamento", "🧾 Boleto"];
const ALL_FOLDERS = "Todas as pastas";
const newId = () => window.crypto?.randomUUID?.() || "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); });

function streamMessage(value) {
  if (!value) return null;
  const line = value.split("\n").find((item) => item.startsWith("data:"));
  if (!line) return null;
  try { return JSON.parse(line.slice(5).trim()); } catch { return null; }
}

function isArtworkProviderError(content) {
  return /^(Não consegui concluir:|Não consegui gerar o parecer|O provedor reserva)/i.test(String(content || "")) ||
    /to use free ai gateway credit|add a credit card|insufficient.*credit/i.test(String(content || ""));
}
function renderInline(content, keyPrefix) {
  const parts = String(content || "").split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g).filter(Boolean);
  return parts.map((part, index) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={keyPrefix + "-" + index}>{part.slice(2,-2)}</strong>;
    if (/^\*[^*]+\*$/.test(part)) return <em key={keyPrefix + "-" + index}>{part.slice(1,-1)}</em>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={keyPrefix + "-" + index}>{part.slice(1,-1)}</code>;
    return <span key={keyPrefix + "-" + index}>{part}</span>;
  });
}

function splitMarkdownCells(line) {
  const cells = [];
  let cell = "", escaped = false;
  for (const char of line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "")) {
    if (escaped) { cell += char; escaped = false; }
    else if (char === "\\") escaped = true;
    else if (char === "|") { cells.push(cell.trim()); cell = ""; }
    else cell += char;
  }
  if (escaped) cell += "\\";
  cells.push(cell.trim());
  return cells;
}

function parseMarkdownTable(lines, start) {
  if (start + 1 >= lines.length || !lines[start].includes("|") || !lines[start + 1].includes("|")) return null;
  const headers = splitMarkdownCells(lines[start]);
  const separators = splitMarkdownCells(lines[start + 1]);
  if (headers.length < 2 || separators.length !== headers.length || !separators.every((cell) => /^:?-{3,}:?$/.test(cell))) return null;
  const rows = [];
  let end = start + 2;
  while (end < lines.length && lines[end].includes("|") && lines[end].trim()) {
    const cells = splitMarkdownCells(lines[end]);
    if (cells.length === headers.length) rows.push(cells);
    end++;
  }
  return rows.length ? { headers, rows, end } : null;
}

function parseBrazilNumber(value) {
  let raw = String(value || "").trim();
  if (!raw) return null;
  const negative = /^\(.*\)$/.test(raw);
  raw = raw.replace(/[R$%\s]/gi, "").replace(/[()]/g, "").replace(/[^\d,.-]/g, "");
  if (!raw || !/\d/.test(raw)) return null;
  if (raw.includes(",")) raw = raw.replace(/\./g, "").replace(",", ".");
  else raw = raw.replace(/,/g, "");
  const number = Number(raw);
  if (!Number.isFinite(number)) return null;
  return negative ? -Math.abs(number) : number;
}

function tableColumnWidths(headers, rows) {
  const weights = headers.map((header, index) => {
    const lengths = rows.map(row => String(row[index] || "").length).sort((a, b) => a - b);
    const typical = lengths[Math.floor((lengths.length - 1) * 0.75)] || 0;
    return Math.sqrt(Math.max(8, Math.min(100, Math.max(header.length, typical))));
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map(weight => (weight / total * 100).toFixed(2) + "%");
}

function MarkdownTable({ headers, rows, chartRequested }) {
  const widths = tableColumnWidths(headers, rows);
  const candidateColumns = headers.map((header, index) => ({ header, index })).filter(({ header, index }) =>
    index > 0 && !/\b(id|os|documento|nota|nf|boleto|parcela|c[oó]digo|refer[eê]ncia)\b/i.test(header)
  );
  const numericColumns = chartRequested ? candidateColumns.map((column) => ({
    ...column,
    values: rows.map((row) => parseBrazilNumber(row[column.index]))
  })).filter((column) => column.values.some((value) => value !== null)) : [];
  const chartColumns = numericColumns.slice(0, 3);
  const maxValue = Math.max(0, ...chartColumns.flatMap((column) => column.values.map((value) => Math.abs(value || 0))));
  const chartRowHeight = 24 + chartColumns.length * 18;
  const chartHeight = 36 + rows.length * chartRowHeight;
  const palette = ["#4d8dff", "#47bd91", "#e2a83b"];
  const chartTitle = chartColumns.length ? "Comparativo visual" : "";

  return <div className="visual-block">
    <style jsx global>{`
        .visual-block{align-self:center;width:100%;max-width:100%;display:flex;flex-direction:column;gap:10px;margin:8px 0 12px}
        .table-wrap{width:100%;min-width:0;max-width:100%;container-type:inline-size;border:1px solid #30323a;border-radius:12px;background:#15161b;overflow:hidden}
        .assistant-table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:13px;line-height:1.5}
        .assistant-table th,.assistant-table td{padding:10px 12px;text-align:left;vertical-align:top;white-space:normal;overflow-wrap:anywhere;word-break:normal;border-bottom:1px solid #282a31}
        .cell-content{white-space:normal;overflow-wrap:anywhere}
        @container (max-width: 560px) {
          .table-detailed .assistant-table,.table-detailed .assistant-table tbody{display:block;width:100%}
          .table-detailed .assistant-table colgroup,.table-detailed .assistant-table thead{display:none}
          .table-detailed .assistant-table tbody tr{display:block;padding:10px 12px;border-bottom:1px solid #30323a}
          .table-detailed .assistant-table tbody tr:last-child{border-bottom:0}
          .table-detailed .assistant-table td{display:grid;grid-template-columns:minmax(85px, 29%) minmax(0, 1fr);gap:8px;padding:5px 0;border:0}
          .table-detailed .assistant-table td::before{content:attr(data-label);font-size:11px;font-weight:600;color:#999ba5;overflow-wrap:anywhere}
          .table-detailed .assistant-table td:first-child .cell-content{font-weight:650}
        }
        @container (max-width: 480px) {
          .table-compact .assistant-table,.table-compact .assistant-table tbody{display:block;width:100%}
          .table-compact .assistant-table colgroup,.table-compact .assistant-table thead{display:none}
          .table-compact .assistant-table tbody tr{display:block;padding:9px 12px;border-bottom:1px solid #30323a}
          .table-compact .assistant-table tbody tr:last-child{border-bottom:0}
          .table-compact .assistant-table td{display:grid;grid-template-columns:minmax(75px, 28%) minmax(0, 1fr);gap:8px;padding:4px 0;border:0}
          .table-compact .assistant-table td::before{content:attr(data-label);font-size:11px;font-weight:600;color:#999ba5}
        }
        html[data-theme="light"] .assistant-table td::before{color:#656874}
        .assistant-table th{position:sticky;top:0;background:#1b1c22;color:#cfd0d6;font-size:10.5px;letter-spacing:.025em;font-weight:650}
        .assistant-table tbody tr:nth-child(even){background:#191a20}
        .assistant-table tbody tr:last-child td{border-bottom:0}
        .assistant-table .total-row{background:#22242b;font-weight:650;color:#f3f3f5}
        .bar-chart-card{min-width:0;padding:14px;border:1px solid #30323a;border-radius:12px;background:#15161b}
        .bar-chart-heading{display:flex;justify-content:space-between;gap:12px;align-items:baseline;margin-bottom:8px}
        .bar-chart-heading strong{font-size:11.5px;font-weight:650;color:#e7e7eb}
        .bar-chart-heading span{font-size:10px;color:#858791}
        .chart-legend{display:flex;flex-wrap:wrap;gap:7px 14px;margin:0 0 8px;color:#a5a6ae;font-size:10px}
        .chart-legend span{display:inline-flex;align-items:center;gap:6px}
        .chart-legend i{width:8px;height:8px;border-radius:50%}
        .chart-scroll{overflow-x:auto;scrollbar-width:thin}
        .bar-chart{display:block;width:100%;min-width:600px;height:auto;overflow:visible}
        .chart-axis{stroke:#3a3c44;stroke-width:1}
        .chart-label{fill:#bdbec5;font-size:10px;font-family:inherit}
        .chart-value{fill:#d6d7dd;font-size:9px;font-family:inherit}
        html[data-theme="light"] .table-wrap,html[data-theme="light"] .bar-chart-card{background:#fff;border-color:#e0e2e7}
        html[data-theme="light"] .assistant-table th{background:#f0f1f4;color:#373942}
        html[data-theme="light"] .assistant-table td{color:#34363e;border-color:#e8e9ed}
        html[data-theme="light"] .assistant-table tbody tr:nth-child(even){background:#f8f9fa}
        html[data-theme="light"] .assistant-table .total-row{background:#eceef2;color:#202127}
        html[data-theme="light"] .bar-chart-heading strong,html[data-theme="light"] .chart-value{color:#34363e;fill:#34363e}
        html[data-theme="light"] .bar-chart-heading span,html[data-theme="light"] .chart-legend{color:#686a73}
        html[data-theme="light"] .chart-label{fill:#555761}
        html[data-theme="light"] .chart-axis{stroke:#d5d7dc}

    `}</style>
    {chartColumns.length > 0 && maxValue > 0 ? <section className="bar-chart-card" aria-label="Gráfico de barras">
      <div className="bar-chart-heading"><strong>{chartTitle}</strong><span>{headers[0]} × valores</span></div>
      {chartColumns.length > 1 ? <div className="chart-legend">{chartColumns.map((column, index) => <span key={"legend-" + index}><i style={{ background: palette[index] }} />{column.header}</span>)}</div> : null}
      <div className="chart-scroll"><svg className="bar-chart" viewBox={"0 0 760 " + chartHeight} role="img" aria-label={"Gráfico de barras: " + headers[0] + " comparado com " + chartColumns.map((column) => column.header).join(", ")}>
        <line x1="154" y1="22" x2="154" y2={chartHeight - 8} className="chart-axis" />
        {rows.map((row, rowIndex) => {
          const yBase = 28 + rowIndex * chartRowHeight;
          const label = row[0].length > 23 ? row[0].slice(0, 22) + "…" : row[0];
          return <g key={"row-" + rowIndex}>
            <text x="8" y={yBase + 13} className="chart-label"><title>{row[0]}</title>{label}</text>
            {chartColumns.map((column, seriesIndex) => {
              const value = column.values[rowIndex];
              if (value === null) return null;
              const width = maxValue ? Math.max(1, Math.abs(value) / maxValue * 430) : 1;
              const y = yBase + seriesIndex * 18;
              return <g key={"series-" + rowIndex + "-" + seriesIndex}>
                <rect x="160" y={y} width={width} height="11" rx="5.5" fill={palette[seriesIndex]}><title>{row[0]} · {column.header}: {row[column.index]}</title></rect>
                <text x={Math.min(600, 168 + width)} y={y + 10} className="chart-value">{row[column.index]}</text>
              </g>;
            })}
          </g>;
        })}
      </svg></div>
    </section> : null}
    <div className={`table-wrap ${headers.length >= 4 ? "table-detailed" : "table-compact"}`}><table className="assistant-table">
      <colgroup>{widths.map((width, index) => <col key={"col-" + index} style={{ width }} />)}</colgroup>
      <thead><tr>{headers.map((header, index) => <th key={"head-" + index}>{renderInline(header, "head-" + index)}</th>)}</tr></thead>
      <tbody>{rows.map((row, rowIndex) => {
        const isTotal = /total|saldo final/i.test(row[0] || "");
        return <tr className={isTotal ? "total-row" : ""} key={"body-" + rowIndex}>{row.map((cell, cellIndex) => <td data-label={headers[cellIndex].replace(/\*\*/g, "")} key={"cell-" + rowIndex + "-" + cellIndex}><span className="cell-content">{renderInline(cell, "cell-" + rowIndex + "-" + cellIndex)}</span></td>)}</tr>;
      })}</tbody>
    </table></div>
  </div>;
}

function renderAssistantText(content, chartRequested = false) {
  const lines = formatAnswerPresentation(content).split("\n");
  const rendered = [];
  const isBullet = line => /^\s*(?:[-*•]|\d+[.)])\s+/.test(line);
  const isHeading = line => /^\s{0,3}#{1,6}\s+/.test(line) || /^\s*\*\*[^*\n]{2,100}\*\*\s*$/.test(line);
  const isRule = line => /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line);
  for (let index = 0; index < lines.length;) {
    const line = lines[index];
    if (!line.trim()) { index++; continue; }
    const table = parseMarkdownTable(lines, index);
    if (table) {
      rendered.push(<MarkdownTable key={"table-" + index} headers={table.headers} rows={table.rows} chartRequested={chartRequested} />);
      index = table.end;
      continue;
    }
    if (isRule(line)) { rendered.push(<hr className="answer-rule" key={"rule-" + index} />); index++; continue; }
    if (isHeading(line)) {
      rendered.push(<strong className="formatted-heading" key={"heading-" + index}>{renderInline(line.replace(/^\s*#{1,6}\s+/, "").replace(/^\s*\*\*|\*\*\s*$/g, ""), "heading-" + index)}</strong>);
      index++; continue;
    }
    if (isBullet(line)) {
      const first = index, ordered = /^\s*\d+[.)]\s+/.test(line), items = [];
      while (index < lines.length && isBullet(lines[index]) && !parseMarkdownTable(lines, index)) {
        items.push(<li key={"item-" + index}>{renderInline(lines[index].replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ""), "item-" + index)}</li>);
        index++;
      }
      rendered.push(ordered ? <ol className="answer-list" key={"list-" + first}>{items}</ol> : <ul className="answer-list" key={"list-" + first}>{items}</ul>);
      continue;
    }
    const first = index, paragraph = [];
    while (index < lines.length && lines[index].trim() && !isHeading(lines[index]) && !isRule(lines[index]) && !isBullet(lines[index]) && !parseMarkdownTable(lines, index)) {
      paragraph.push(lines[index].trim()); index++;
    }
    rendered.push(<p className="answer-paragraph" key={"paragraph-" + first}>{renderInline(paragraph.join(" "), "paragraph-" + first)}</p>);
  }
  return <><style jsx global>{`
    .assistant-bubble .answer-paragraph{margin:0 0 14px;line-height:1.7}
    .assistant-bubble .answer-paragraph:last-child{margin-bottom:0}
    .assistant-bubble .answer-list{margin:6px 0 14px;padding-left:23px}
    .assistant-bubble .answer-list li{padding:2px 0}
    .assistant-bubble .answer-rule{border:0;border-top:1px solid #383a43;margin:16px 0}
    .assistant-bubble .formatted-heading{display:block;margin:15px 0 8px;font-size:1.05em}
  `}</style>{rendered}</>;
}

function readableProgress(value) {
  const message = String(value || "").trim().replace(/…$/, "");
  if (/procurando registros em (.+)/i.test(message)) return `Buscando dados: ${message.match(/procurando registros em (.+)/i)[1]}`;
  if (/varrendo|varredura.*(iniciada|andamento)/i.test(message)) return "Varrendo fontes e históricos";
  if (/backup/i.test(message)) return "Conferindo backups";
  if (/extraindo|extração/i.test(message)) return "Extraindo conteúdo dos arquivos";
  if (/cruzando|cruzar/i.test(message)) return "Cruzando informações";
  if (/calculando|recalculando/i.test(message)) return "Conferindo cálculos";
  if (/gerando (o )?pdf|criando (o )?pdf/i.test(message)) return "Preparando o PDF";
  if (/lendo os arquivos enviados/i.test(message)) return "Lendo os arquivos anexados";
  if (/separando arte final/i.test(message)) return "Separando arte, gabarito e referências";
  if (/enviando arquivo (.+) para conferência segura/i.test(message)) return `Preparando arquivo ${message.match(/enviando arquivo (.+) para conferência segura/i)[1]}`;
  if (/preparando (o arquivo|os arquivos)/i.test(message)) return "Preparando os anexos";
  if (/entendendo (o que você pediu|sua solicitação)/i.test(message)) return "Entendendo seu pedido";
  if (/conferindo sua sessão/i.test(message)) return "Preparando a consulta";
  if (/buscando memórias relacionadas/i.test(message)) return "Buscando informações relacionadas";
  if (/consultando o modelo de ia/i.test(message)) return "Preparando a análise";
  if (/openai|gemini|provedor alternativo|próximo provedor|modelo principal|modelo.*ocupado|alta demanda|temporariamente indisponível/i.test(message)) return "Organizando a resposta";
  if (/conferindo os registros encontrados/i.test(message)) return "Conferindo os dados encontrados";
  if (/salvando esta conversa/i.test(message)) return "Salvando esta conversa";
  if (/salvando o parecer/i.test(message)) return "Salvando o parecer no histórico";
  if (/iniciando consulta/i.test(message)) return "Iniciando a consulta";
  return message || "Organizando a resposta";
}
function artworkDisplayContent(content) {
  if (/to use free ai gateway credit|add a credit card|provedor reserva|serviços de IA estão indisponíveis/i.test(String(content||"")))
    return "Não consegui concluir a conferência nesta tentativa. Nenhum parecer foi liberado. Tente novamente.";
  return content;
}
function BackupMessage({content}) {
  const [open,setOpen]=useState(false);
  const line=content.indexOf("\n");
  const title=(line<0?content:content.slice(0,line)).replace(/\*\*/g,"");
  return <details onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary style={{cursor:"pointer",fontWeight:600}}>{title}</summary>
    {open&&<pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",font:"inherit"}}>{line<0?"":content.slice(line+1).trim()}</pre>}
  </details>;
}
function PdfReportAttachment({file}){
  const [error,setError]=useState("");
  async function download(){
    setError("");
    const {data,error:e}=await supabase.storage.from("arthur-anexos").createSignedUrl(file.storagePath,3600,{download:file.filename});
    if(e||!data?.signedUrl){setError("Não consegui abrir o PDF. Tente novamente.");return;}
    const a=document.createElement("a");a.href=data.signedUrl;a.download=file.filename;a.click();
  }
  return <div style={{margin:"12px 0",border:"1px solid #8885",borderRadius:12,padding:12,display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}>
    <span aria-hidden="true" style={{color:"#b52e34",fontWeight:700}}>PDF</span>
    <span style={{flex:1,minWidth:120,overflowWrap:"anywhere"}}>{file.filename}<small style={{display:"block",opacity:.7}}>Relatório para impressão · A4</small></span>
    <button type="button" onClick={()=>void download()}>⬇ Baixar PDF</button>
    {error && <span role="alert">{error}</span>}
  </div>;
}

export default function ArthurChat({ initialFolder = FOLDERS[0], lockFolder = false, artMode = false, titulo = "Agente Arthur", subtitulo = "" }) {
  const sidebarCollapsed=useDesktopSidebarCollapsed();
  const [messages, setMessages] = useState([]);
  const [replyTo, setReplyTo] = useState(null);
  const composerInput = useRef(null);
  function selectReply(message) {
    setReplyTo({requestId:message.requestId, preview:String(message.content||"").replace(/\s+/g," ").slice(0,160)});
    composerInput.current?.focus();
  }
  const [visibleCount,setVisibleCount]=useState(60);
  const [findOpen,setFindOpen]=useState(false);
  const [findTarget,setFindTarget]=useState(null);
  const previousPrompts=useMemo(()=>{let previous="";return messages.map(m=>{const p=previous;if(m.role==="user")previous=m.content||"";return p;});},[messages]);
  const renderStart=findTarget!==null ? Math.max(0,findTarget-35) : Math.max(0,messages.length-visibleCount);
  const renderEnd=findTarget!==null ? Math.min(messages.length,findTarget+36) : messages.length;
  const previousScroll=useRef(null);
  const [responseMeta, setResponseMeta] = useState({});
  const [responseUserId, setResponseUserId] = useState("");
  const [savedOpen, setSavedOpen] = useState(false);
  const [savedSnippets, setSavedSnippets] = useState({});
  const [jumpRequest, setJumpRequest] = useState("");
  const workSteps = useRef([]);
  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      const uid = data?.session?.user?.id;
      if (!uid || !active) return;
      const meta = await loadResponseMeta(uid);
      if (active) { setResponseUserId(uid); setResponseMeta(meta); }
    })().catch(() => {});
    return () => { active = false; };
  }, []);
  async function updateResponseMeta(requestId, conversation, patch, uid = responseUserId) {
    if (!requestId || !uid) return false;
    setResponseMeta((old) => ({ ...old, [requestId]: { ...old[requestId], ...patch, conversationId: conversation, updatedAt: Date.now() } }));
    return saveResponseMeta(uid, requestId, conversation, patch);
  }
  useEffect(() => {
    if (!jumpRequest) return;
    const element = document.getElementById("response-" + jumpRequest) || document.getElementById("mensagem-" + (messages.find(m=>m.role==="assistant" && m.requestId===jumpRequest)?.id||""));
    if (element) { element.scrollIntoView({ block: "center", behavior: "smooth" }); setJumpRequest(""); }
    else {
      const index=messages.findIndex(m=>m.role==="assistant" && m.requestId===jumpRequest);
      if(index>=0) setVisibleCount(Math.max(60,messages.length-index));
    }
  }, [jumpRequest, messages, visibleCount]);
  useEffect(() => {
    if (!savedOpen) return;
    let active = true;
    const ids = Object.keys(responseMeta).filter((id) => responseMeta[id].saved);
    if (!ids.length) { setSavedSnippets({}); return; }
    (async () => {
      const snippets = {};
      for (let index = 0; index < ids.length; index += 100) {
        const { data } = await supabase.from("arthur_mensagens").select("request_id,conteudo").eq("papel", "assistant").in("request_id", ids.slice(index, index + 100));
        for (const row of data || []) snippets[row.request_id] = String(row.conteudo || "").replace(/[*#]/g, "").slice(0, 90);
      }
      if (active) setSavedSnippets(snippets);
    })().catch(() => {});
    return () => { active = false; };
  }, [savedOpen, responseMeta]);
  const [conversations, setConversations] = useState([]);
  const [orgReady,setOrgReady]=useState(false);
  const [chatLoadFailed,setChatLoadFailed]=useState(false);
  const [chatReload,setChatReload]=useState(0);
  const [showArchived,setShowArchived]=useState(false);
  const [customFolders, setCustomFolders] = useState([]);
  const [modelChoice,setModelChoice]=useState("auto");
  useEffect(()=>{try{setModelChoice(localStorage.getItem("arthur-model-choice")||"auto");}catch{}},[]);
  function changeModel(id){setModelChoice(id);try{localStorage.setItem("arthur-model-choice",id);}catch{}}
  const [text, setText] = useState("");
  const [slash,setSlash]=useState("");
  const [slashIndex,setSlashIndex]=useState(0);
  const [slashDismissed,setSlashDismissed]=useState(false);
  const slashMatch=!slash&&!slashDismissed?text.match(/^\/([\p{L}-]*)$/iu):null;
  const slashItems=slashMatch?COMMANDS.filter(c=>normalizeScan(c.name).startsWith(normalizeScan(slashMatch[1]))):[];
  function chooseSlash(name){setSlash(name);setText("");setSlashIndex(0);setSlashDismissed(false);if(name==="pdf")setOutputMode("pdf");}
  const [files, setFiles] = useState([]);
  const [draggingFiles, setDraggingFiles] = useState(false);
  const dragDepth = useRef(0);
  const dropPreparing = useRef(false);
  const [preparingFiles,setPreparingFiles]=useState(false);
  const [busy, setBusy] = useState(false);
  const [activeJob, setActiveJob] = useState("");
  const [activeScan,setActiveScan]=useState(false);
  const [jobStarted,setJobStarted]=useState(null);
  const [outputMode,setOutputMode]=useState("");
  const [editRequest, setEditRequest] = useState("");
  
  const [switching, setSwitching] = useState(true);
  const [progress, setProgress] = useState("");
  const [progressSteps, setProgressSteps] = useState([]);
  const [progressOpen, setProgressOpen] = useState(false);
  const [error, setError] = useState("");
  const [historyWarning, setHistoryWarning] = useState("");
  const [conversationId, setConversationId] = useState("");
  useEffect(()=>{
    function confirmed(event){
      const detail=event.detail;
      if(!detail?.requestId || !detail.content)return;
      setMessages(old=>{
        if(!old.some(m=>m.requestId===detail.originalRequestId) || old.some(m=>m.requestId===detail.requestId))return old;
        return [...old,{role:"assistant",requestId:detail.requestId,content:detail.content,
          timestamp:new Date().toISOString(),attachments:[]}];
      });
    }
    window.addEventListener("arthur:pagamento-confirmado",confirmed);
    window.addEventListener("arthur:acao-confirmada",confirmed);
    return ()=>{
      window.removeEventListener("arthur:pagamento-confirmado",confirmed);
      window.removeEventListener("arthur:acao-confirmada",confirmed);
    };
  },[]);

  const searchJumpDone=useRef(false);
  useEffect(()=>{
    if(searchJumpDone.current||!conversationId||!messages.length)return;
    const params=new URLSearchParams(window.location.search);
    const target=params.get("mensagem"), requested=params.get("conversa");
    if(!target||requested!==conversationId)return;
    const index=messages.findIndex(m=>String(m.id)===target);
    if(index<0)return;
    if(index<messages.length-visibleCount){setVisibleCount(messages.length-index);return;}
    const el=document.getElementById("mensagem-"+target);
    if(el){el.scrollIntoView({block:"center",behavior:"smooth"});searchJumpDone.current=true;}
  },[conversationId,messages,visibleCount]);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  useEffect(() => {
    const refresh = () => setPendingSyncCount(conversationId ? Number(window.localStorage.getItem("arthur-sync-pending:" + conversationId) || 0) : 0);
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    return () => { window.removeEventListener("focus", refresh); window.removeEventListener("storage", refresh); };
  }, [conversationId]);
  const [selectedFolder, setSelectedFolder] = useState(initialFolder);
  const [editingId, setEditingId] = useState("");
  const [editingTitle, setEditingTitle] = useState("");
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobileModulePickerOpen, setMobileModulePickerOpen] = useState(false);
  const [desktopPickerOpen,setDesktopPickerOpen]=useState(false);
  const desktopPickerRef=useRef(null);
  useEffect(()=>{
    if(!desktopPickerOpen)return;
    const close=e=>{if(e.type==="keydown"?e.key==="Escape":!desktopPickerRef.current?.contains(e.target))setDesktopPickerOpen(false);};
    document.addEventListener("pointerdown",close);document.addEventListener("keydown",close);
    return()=>{document.removeEventListener("pointerdown",close);document.removeEventListener("keydown",close);};
  },[desktopPickerOpen]);
  const previewUrls = useRef(new Set());
  function releasePreviews() { previewUrls.current.forEach((url) => URL.revokeObjectURL(url)); previewUrls.current.clear(); }
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const audioRef = useRef(null);
  const timerRef = useRef(null);
  const mountedRef = useRef(true);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [micStarting, setMicStarting] = useState(false);
  const [micError, setMicError] = useState("");
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      releasePreviews();
      clearTimeout(timerRef.current);
      if (recorderRef.current) { recorderRef.current.onstop = null; if (recorderRef.current.state !== "inactive") recorderRef.current.stop(); }
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function transcribeAudio() {
    const audio = audioRef.current;
    if (!audio) return;
    setTranscribing(true); setMicError("");
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !data?.session?.access_token) throw new Error("Entre novamente no Arthur.");
      const response = await fetch("/api/transcricao", {
        method: "POST",
        headers: { Authorization: "Bearer " + data.session.access_token, "Content-Type": audio.type || "audio/webm" },
        body: audio
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.text) throw new Error(result.error || "Não consegui transcrever. Tente novamente.");
      if (!mountedRef.current) return;
      setText((previous) => (previous.trimEnd() + " " + result.text.trim()).trimStart());
      audioRef.current = null;
    } catch (err) { if (mountedRef.current) setMicError(err.message || "Falha na transcrição."); }
    finally { if (mountedRef.current) setTranscribing(false); }
  }

  async function toggleMicrophone() {
    if (recorderRef.current?.state === "recording") { recorderRef.current.stop(); return; }
    if (micStarting || transcribing) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setMicError("A gravação exige HTTPS e um navegador compatível."); return;
    }
    setMicStarting(true); setMicError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      streamRef.current = stream;
      const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = type ? new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 64000 }) : new MediaRecorder(stream);
      const chunks = [];
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => { setMicError("A gravação falhou. Tente novamente."); stream.getTracks().forEach((track) => track.stop()); setListening(false); };
      recorder.onstop = () => {
        clearTimeout(timerRef.current);
        stream.getTracks().forEach((track) => track.stop());
        recorderRef.current = null;
        if (!mountedRef.current) return;
        setListening(false);
        const audio = new Blob(chunks, { type: (recorder.mimeType || "audio/webm").split(";")[0] });
        if (!audio.size) { setMicError("Nenhum áudio foi capturado."); return; }
        audioRef.current = audio;
        void transcribeAudio();
      };
      recorder.start(); setListening(true);
      timerRef.current = setTimeout(() => { if (recorder.state === "recording") recorder.stop(); }, 120000);
    } catch (err) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      setMicError(({ NotAllowedError: "Permita o microfone nas configurações do navegador.", NotReadableError: "O microfone está ocupado ou indisponível. Feche outros aplicativos de áudio e tente novamente.", NotFoundError: "Nenhum microfone foi encontrado.", SecurityError: "Abra o Arthur em uma aba HTTPS do navegador." })[err.name] || "Falha ao acessar o microfone. Tente gravar pelo dispositivo.");
    } finally { if (mountedRef.current) setMicStarting(false); }
  }
  const scrollRef = useRef(null);
  const followBottom=useRef(true), smoothScroll=useRef(false), scrollTimer=useRef(null);
  const [showScrollDown,setShowScrollDown]=useState(false);
  const handleMessageScroll=useCallback(()=>{
    const el=scrollRef.current;if(!el)return;
    const distance=Math.max(0,el.scrollHeight-el.clientHeight-el.scrollTop);
    if(smoothScroll.current && distance>48)return;
    if(smoothScroll.current){smoothScroll.current=false;clearTimeout(scrollTimer.current);}
    followBottom.current=distance<=48;
    setShowScrollDown(distance>120);
  },[]);
  const interruptSmoothScroll=useCallback(()=>{
    if(!smoothScroll.current)return;
    smoothScroll.current=false;clearTimeout(scrollTimer.current);handleMessageScroll();
  },[handleMessageScroll]);
  function scrollToLatest(){
    const el=scrollRef.current;if(!el)return;
    clearTimeout(scrollTimer.current);followBottom.current=true;setShowScrollDown(false);
    const reduced=window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    smoothScroll.current=!reduced;
    el.scrollTo({top:el.scrollHeight,behavior:reduced?"auto":"smooth"});
    if(!reduced)scrollTimer.current=setTimeout(()=>{smoothScroll.current=false;handleMessageScroll();},1600);
  }
  useEffect(()=>()=>clearTimeout(scrollTimer.current),[]);
  useLayoutEffect(()=>{
    clearTimeout(scrollTimer.current);smoothScroll.current=false;followBottom.current=true;setShowScrollDown(false);
    if(scrollRef.current)scrollRef.current.scrollTop=scrollRef.current.scrollHeight;
  },[conversationId]);
  useEffect(()=>{setVisibleCount(60);setFindTarget(null);setReplyTo(null);previousScroll.current=null;},[conversationId]);
  useLayoutEffect(()=>{
    if(previousScroll.current!==null && scrollRef.current){
      scrollRef.current.scrollTop=scrollRef.current.scrollHeight-previousScroll.current;
      previousScroll.current=null;
    }
  },[visibleCount]);
  function showOlder(){
    followBottom.current=false;
    if(scrollRef.current)previousScroll.current=scrollRef.current.scrollHeight-scrollRef.current.scrollTop;
    setVisibleCount(n=>n+60);
  }
  const fileRef = useRef(null);
  const storageKey = lockFolder ? `arthur-conversa-id:${initialFolder}` : "arthur-conversa-id";

  useLayoutEffect(()=>{
    if(followBottom.current && !smoothScroll.current && scrollRef.current){
      scrollRef.current.scrollTop=scrollRef.current.scrollHeight;setShowScrollDown(false);
    }
  },[messages,busy,progress]);

  function reportProgress(message) {
    const next = String(message || "Trabalhando nisso…");
    const label = readableProgress(next);
    if (workSteps.current[workSteps.current.length - 1] !== label) workSteps.current = [...workSteps.current, label].slice(-20);
    setProgress(next);
    setProgressSteps((old) => old[old.length - 1] === next ? old : [...old, next].slice(-10));
  }

  const loadConversationMessages = useCallback(async (id) => {
    const rows = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error: loadError } = await supabase.from("arthur_mensagens")
        .select("id,request_id,papel,conteudo,anexo,criado_em").eq("conversa_id", id)
        .order("criado_em", { ascending: true }).order("id", { ascending: true }).range(offset, offset + 499);
      if (loadError) throw loadError;
      rows.push(...(data || []));
      if (!data || data.length < 500) break;
    }
    const jobTimes=new Map(),modelNames=new Map();
    const ids=[...new Set(rows.filter(r=>r.papel==="assistant" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(r.request_id||"")).map(r=>r.request_id))];
    for(let i=0;i<ids.length;i+=100){
      const {data:jobs,error}=await supabase.from("arthur_chat_jobs").select("id,status,iniciado_em,atualizado_em,resultado").in("id",ids.slice(i,i+100)).eq("conversa_id",id);
      if(!error)for(const job of jobs||[])if(job.status==="complete"){jobTimes.set(job.id,elapsedSeconds(job.iniciado_em,job.atualizado_em));modelNames.set(job.id,job.resultado?.modelUsed);}
    }
    const linkedMessage=window.location.hash.match(/^#(mensagem-\d+)$/)?.[1];
    setMessages(rows.map((row) => {
      const source = row.anexo?.origem === "ChatGPT" ? row.anexo?.sourceUrl : "";
      const sourceUrl = typeof source === "string" && /^https:\/\/chatgpt\.com\/(?:c|g\/[^/]+\/c)\/[a-zA-Z0-9-]+$/.test(source) ? source : "";
      const stored = ((row.anexo?.tipo==="alerta_boleto" || row.anexo?.tipo==="resposta_vinculada") ? row.anexo.arquivos||[] : Array.isArray(row.anexo) ? row.anexo : row.anexo ? [row.anexo] : []).filter((item) => item?.filename);
      const attachments = stored.map((item) => ({ name: item.filename, mimeType: item.mimeType, storagePath: item.storagePath, storageBucket: item.storageBucket }));
      return { id:row.id, replyTo:row.anexo?.tipo==="resposta_vinculada"?row.anexo.resposta:null, boletoItems:row.anexo?.tipo==="alerta_boleto"?row.anexo.boletos||[]:null, role: row.papel, timestamp:row.criado_em, seconds:jobTimes.get(row.request_id), modelUsed:modelNames.get(row.request_id), requestId: row.request_id, content: row.conteudo, outputMode:row.anexo?.outputMode || "", pdf:row.anexo?.pdf || null, sourceUrl, attachments, fileName: attachments.map((item) => item.name).join(", ") || null };
    }));
    if(linkedMessage)requestAnimationFrame(()=>requestAnimationFrame(()=>{
      document.getElementById(linkedMessage)?.scrollIntoView({block:"center"});
    }));
  }, []);

  const refreshConversations = useCallback(async (preferredId) => {
    const userId=await chatUserId();
    let list = [], offset = 0, organized = true;
    for (;;) {
      const columns=organized ? "id,titulo,pasta,criado_em,atualizado_em,fixado_em,arquivado_em,excluir_apos" : "id,titulo,pasta,criado_em,atualizado_em";
      let result = await supabase.from("arthur_conversas").select(columns)
        .eq("usuario_id",userId).order("atualizado_em",{ascending:false}).order("id").range(offset,offset+499);
      if (result.error && offset===0 && ["42703","PGRST204"].includes(result.error.code)) {
        organized=false;
        result=await supabase.from("arthur_conversas").select("id,titulo,pasta,criado_em,atualizado_em")
          .eq("usuario_id",userId).order("atualizado_em",{ascending:false}).order("id").range(0,499);
      }
      if(result.error) throw result.error;
      list.push(...(result.data||[]));
      if(!result.data || result.data.length<500) break;
      offset+=500;
    }
    setOrgReady(organized);
    if(!organized) setHistoryWarning("Para fixar, arquivar e excluir, aplique a migração de organização de chats no Supabase.");
    const activeList=list.filter(c=>!c.arquivado_em && !c.excluir_apos);
    const { data: moduleRows, error: modulesError } = await supabase.from("arthur_modulos").select("nome,icone").order("nome").limit(100);
    const extraFolders = modulesError ? [] : (moduleRows || []).map((item) => `${item.icone || "📁"} ${item.nome}`);
    setCustomFolders(extraFolders);
    setConversations(list);
    const params=new URLSearchParams(window.location.search);
    const boletoFolder=params.get("pasta")==="boletos";
    const requested = params.get("conversa") || (boletoFolder?list.find(c=>c.pasta==="🧾 Boleto"&&!c.excluir_apos&&!c.arquivado_em)?.id:"");
    let selectedId = boletoFolder&&!requested?"":(list.some((item) => item.id === requested && !item.excluir_apos) ? requested : "") || preferredId || window.localStorage.getItem(storageKey);
    if (lockFolder && !activeList.some((item) => item.id === selectedId && (item.pasta || FOLDERS[0]) === initialFolder)) selectedId = "";
    if (!list.some((item) => item.id === selectedId && !item.excluir_apos)) selectedId = boletoFolder&&!requested?"":lockFolder ? (activeList.find((item) => (item.pasta || FOLDERS[0]) === initialFolder)?.id || "") : (activeList[0]?.id || "");
    if (!selectedId) {
      selectedId = newId();
      const newFolder = boletoFolder?"🧾 Boleto":lockFolder ? initialFolder : FOLDERS[0];
      const { error: createError } = await supabase.from("arthur_conversas").insert({ id: selectedId, usuario_id:userId, titulo: boletoFolder?"Boletos · Alertas":"Nova conversa", pasta: newFolder });
      if (createError) throw createError;
      const created = { id: selectedId, titulo: boletoFolder?"Boletos · Alertas":"Nova conversa", pasta: newFolder, criado_em: new Date().toISOString(), atualizado_em: new Date().toISOString() };
      setConversations((old) => [created, ...old]);
    }
    setConversationId(selectedId);
    setSelectedFolder(list.find((item) => item.id === selectedId)?.pasta || (boletoFolder?"🧾 Boleto":lockFolder ? initialFolder : FOLDERS[0]));
    window.localStorage.setItem(storageKey, selectedId);
    await loadConversationMessages(selectedId);
  }, [initialFolder, loadConversationMessages, lockFolder, storageKey]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await refreshConversations();
        if (active) setChatLoadFailed(false);
      } catch (e) {
        if (!active) return;
        console.error("Falha ao carregar chats",e?.code || e?.name || "erro");
        setConversationId("");
        setChatLoadFailed(true);
        setHistoryWarning(chatLoadError(e));
      } finally { if (active) setSwitching(false); }
    })();
    return () => { active = false; };
  }, [refreshConversations,chatReload]);

  async function createConversation(folderName = lockFolder ? initialFolder : ([ALL_FOLDERS,BUSCA_PASTA].includes(selectedFolder) ? FOLDERS[0] : selectedFolder)) {
    if ((busy && !activeJob) || switching) return;
    setError(""); setHistoryWarning("");
    const id = newId();
    const createdAt = new Date().toISOString();
    try {
      const userId=await chatUserId();
      const { error: createError } = await supabase.from("arthur_conversas").insert({ id, usuario_id:userId, titulo: "Nova conversa", pasta: folderName });
      if (createError) throw createError;
      setChatLoadFailed(false);
    } catch(e) {
      setChatLoadFailed(true); setHistoryWarning(chatLoadError(e)); return;
    }
    setActiveJob("");setActiveScan(false);setBusy(false);setJobStarted(null);setProgress("");setProgressSteps([]);
    setConversations((old) => [{ id, titulo: "Nova conversa", pasta: folderName, criado_em: createdAt, atualizado_em: createdAt }, ...old]);
    setSelectedFolder(folderName); setShowArchived(false);
    setConversationId(id); window.localStorage.setItem(storageKey, id);
    setMobileSidebarOpen(false); setMobileModulePickerOpen(false);
    releasePreviews(); setMessages([]); setText(""); setFiles([]);    if (fileRef.current) fileRef.current.value = "";
  }

  async function openConversation(id) {
    if (id === conversationId) {
      if(selectedFolder===BUSCA_PASTA) setSelectedFolder(conversations.find(item=>item.id===id)?.pasta || FOLDERS[0]);
      setMobileSidebarOpen(false); return true;
    }
    if ((busy && !activeJob) || switching) return false;
    setFindOpen(false);setFindTarget(null);
    setSwitching(true); setError(""); setHistoryWarning("");
    try {
      await loadConversationMessages(id);
      setActiveJob("");setActiveScan(false);setBusy(false);setJobStarted(null);setProgress("");setProgressSteps([]);setProgressOpen(false);
      setConversationId(id); window.localStorage.setItem(storageKey, id);
      setMobileSidebarOpen(false); setMobileModulePickerOpen(false);
      setSelectedFolder(conversations.find((item) => item.id === id)?.pasta || (lockFolder ? initialFolder : FOLDERS[0]));
      releasePreviews(); setText(""); setFiles([]); if (fileRef.current) fileRef.current.value = "";
      return true;
    } catch (e) { setError(`Não consegui abrir esse chat: ${e.message}`); return false; }
    finally { setSwitching(false); }
  }

  async function chooseFolder(folderName) {
    if (lockFolder) return;
    if(folderName===BUSCA_PASTA){setSelectedFolder(BUSCA_PASTA);setMobileModulePickerOpen(false);setMobileSidebarOpen(false);return;}
    setSelectedFolder(folderName); setMobileModulePickerOpen(false); setShowArchived(false);
    if (folderName === ALL_FOLDERS) { setMobileSidebarOpen(false); return; }    const latest = conversations.find((item) => !item.arquivado_em && !item.excluir_apos && (item.pasta || FOLDERS[0]) === folderName);
    if (latest) await openConversation(latest.id);
    else await createConversation(folderName);
  }

  async function saveConversationTitle(id) {
    const title = editingTitle.trim().slice(0, 100);
    if (!title) { setEditingId(""); return; }
    const { data, error: renameError } = await supabase.from("arthur_conversas").update({ titulo: title, atualizado_em: new Date().toISOString() }).eq("id", id).select("id").maybeSingle();
    if (renameError || !data) {
      setHistoryWarning("Não consegui salvar o nome do chat. Confira se a migração de conversas foi executada no Supabase.");
      return;
    }
    setConversations((old) => old.map((item) => item.id === id ? { ...item, titulo: title } : item));
    setEditingId(""); setEditingTitle("");
  }

  const documentTypes = {
    txt:"text/plain", md:"text/markdown", csv:"text/csv",
    docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  };
  function fileType(file) {
    const ext = file.name.split(".").pop().toLowerCase();
    if (documentTypes[ext]) return documentTypes[ext];
    if (["image/png","image/jpeg","image/webp","application/pdf"].includes(file.type)) return file.type;
    return ({png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",pdf:"application/pdf"})[ext] || "";
  }
  async function prepareFiles(selected, existing = []) {
    setError("");
    try {
      const expanded = [];
      for (const file of selected) {
        if (/\.zip$/i.test(file.name)) {
          if (file.size > 15 * 1024 * 1024) throw new Error("Cada arquivo pode ter até 15 MB.");
          const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {filter: e => !e.name.endsWith("/") && e.originalSize <= 15 * 1024 * 1024 && !e.name.startsWith("__MACOSX/")});
          for (const [name, bytes] of Object.entries(entries)) {
            if (!name.endsWith("/")) expanded.push(new File([bytes], name.split("/").pop()));
          }
        } else expanded.push(file);
        if (existing.length + expanded.length > 10) throw new Error("Envie no máximo 10 arquivos.");
      }
      if (!expanded.length) throw new Error("Nenhum arquivo compatível encontrado.");
      if (expanded.some(f => f.size > 15 * 1024 * 1024)) throw new Error("Cada arquivo pode ter até 15 MB.");
      const types = expanded.map(fileType);
      if (types.some(type => !type || (artMode && !["image/png","image/jpeg","image/webp","application/pdf"].includes(type))))
        throw new Error("Use imagens, PDF, TXT, MD, CSV, DOCX ou XLSX.");
      return expanded.map((raw,index) => {
        const previewUrl=URL.createObjectURL(raw); previewUrls.current.add(previewUrl);
        return {raw,name:raw.name,mimeType:types[index],size:raw.size,previewUrl};
      });
    } catch(e) { setError(e.message || "Não consegui abrir os arquivos."); return null; }
  }
  async function stageFiles(selected) {
    if (!selected.length || dropPreparing.current || busy || switching) return;
    dropPreparing.current=true; setPreparingFiles(true);
    try {
      const prepared=await prepareFiles(selected,files);
      if(prepared) setFiles(old=>[...old,...prepared]);
    } finally { dropPreparing.current=false; setPreparingFiles(false); }
  }
  async function selectFile(event) {
    const selected=Array.from(event.target.files || []); event.target.value="";
    await stageFiles(selected);
  }
  function hasDraggedFiles(event) {
    return Array.from(event.dataTransfer?.types || []).includes("Files");
  }
  function dragEnter(event) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault(); dragDepth.current++;
    if (!busy && !switching) setDraggingFiles(true);
  }
  function dragOver(event) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault(); event.dataTransfer.dropEffect = busy || switching ? "none" : "copy";
  }
  function dragLeave(event) {
    if (!hasDraggedFiles(event) && !dragDepth.current) return;
    event.preventDefault(); dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (!dragDepth.current) setDraggingFiles(false);
  }
  async function dropFiles(event) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault(); event.stopPropagation();
    dragDepth.current = 0; setDraggingFiles(false);
    if (busy || switching || listening || transcribing || micStarting || dropPreparing.current) return;
    const selected = Array.from(event.dataTransfer.files || []);
    if (!selected.length) return;
    await stageFiles(selected);
  }

  function removeFile(index) {
    const url = files[index]?.previewUrl;
    if (url) { URL.revokeObjectURL(url); previewUrls.current.delete(url); }
    setFiles((old) => old.filter((_, itemIndex) => itemIndex !== index));
    if (fileRef.current) fileRef.current.value = "";
  }

  async function readAgentStream(response) {
    if (!response.ok) {
      const raw = await response.text();
      try { throw new Error(JSON.parse(raw).error || `Servidor HTTP ${response.status}.`); }
      catch (e) { if (e instanceof SyntaxError) throw new Error(`Servidor HTTP ${response.status}.`); throw e; }
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error("O servidor não iniciou o fluxo de resposta.");
    const decoder = new TextDecoder();
    let buffer = ""; let result = null;
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      const frames = buffer.split("\n\n"); buffer = frames.pop() || "";
      for (const frame of frames) {
        const event = streamMessage(frame);
        if (!event) continue;
        if (event.type === "progress") reportProgress(event.message || "Trabalhando nisso…");
        if (event.type === "done") result = event;
      }
      if (done) break;
    }
    const finalEvent = result || streamMessage(buffer);
    if (!finalEvent || finalEvent.type !== "done") throw new Error("A conexão terminou antes de o Arthur concluir a resposta.");
    if (!finalEvent.ok || finalEvent.payload?.error) throw new Error(finalEvent.payload?.error || "Não consegui concluir agora.");
    return finalEvent.payload;
  }

  async function send() {
    const upload = files;
    if (dropPreparing.current) return;
    if (!conversationId) { setHistoryWarning("Abra ou crie um chat antes de enviar."); return; }
    if (listening || transcribing || micStarting) return;
    const rawPrompt = text.trim() || (upload.length ? (artMode ? "Confira os arquivos anexados. Compare a arte com as referências e apresente o parecer técnico." : "Analise o arquivo anexado e resuma as informações importantes.") : "");
    const prompt=slash?"/"+slash+(rawPrompt?" "+rawPrompt:""):rawPrompt;
    if (!prompt || busy || switching) return;
    followBottom.current=true;setShowScrollDown(false);
    const started = performance.now();
    workSteps.current = [];
    const fileNames = upload.map((item) => item.name).join(", ");
    const selectedReply=replyTo;
    const userMessage = { role: "user", replyTo:selectedReply, timestamp:new Date().toISOString(), content: prompt, fileName: fileNames || null, attachments: upload.map(({ name, mimeType, previewUrl }) => ({ name, mimeType, previewUrl })) };
    setJobStarted(new Date().toISOString());
    setBusy(true); setProgressSteps([]); setProgressOpen(false); reportProgress(upload.length ? (artMode ? "Preparando os arquivos para a conferência…" : "Preparando o arquivo para análise…") : "Entendendo sua solicitação…"); setError("");
    const previous = messages.slice(-12).map((m) => ({ role: m.role === "assistant" ? "model" : "user", content: (m.fileName ? `${m.content} [arquivo(s) anexado(s): ${m.fileName}]` : m.content).slice(0, 2000) }));
    setMessages((old) => [...old, userMessage]); setText("");setSlash("");setSlashDismissed(false);setReplyTo(null);
    setFiles([]); if (fileRef.current) fileRef.current.value = "";
    const requestId = newId();
    let conversationTitle = "";
    let folderName = "";
    try {
      const current = conversations.find((item) => item.id === conversationId);
      conversationTitle = !current || current.titulo === "Nova conversa" ? prompt.slice(0, 72) : current.titulo;
      folderName = current?.pasta || (selectedFolder === ALL_FOLDERS ? FOLDERS[0] : selectedFolder);
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      const userId = sessionData?.session?.user?.id;
      if (userId) setResponseUserId(userId);
      if (sessionError || !token || !userId) throw new Error("Sua sessão expirou. Entre novamente no Arthur.");

      // Textos extensos seguem pelo Storage para não exceder o limite HTTP da função.
      let messageStoragePath = "";
      if (new TextEncoder().encode(prompt).length > 24000) {
        messageStoragePath = `${userId}/${conversationId}/${requestId}-mensagem.txt`;
        const {error: textError} = await supabase.storage.from("arthur-anexos").upload(
          messageStoragePath, new Blob([prompt], {type:"text/plain;charset=utf-8"}),
          {contentType:"text/plain;charset=utf-8",upsert:false}
        );
        if (textError) throw new Error("Não consegui guardar o texto completo. Sua mensagem continua no campo para tentar novamente.");
      }
      const preparedUploads = await Promise.all(upload.map(async (item, index) => {
        if(item.storagePath && !item.raw) return {attachment:{filename:item.name,mimeType:item.mimeType,storagePath:item.storagePath,storageBucket:item.storageBucket}};
        reportProgress(`Preparando arquivo ${index+1} de ${upload.length}…`);
        const safeName=item.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-100)||"arquivo";
        const storagePath=`${userId}/${conversationId}/${requestId}-${index}-${safeName}`;
        const {error:storageError}=await supabase.storage.from("arthur-anexos").upload(storagePath,item.raw,{contentType:item.mimeType,upsert:false});
        if(storageError)throw new Error("Não consegui guardar o anexo: "+storageError.message);
        return {attachment:{filename:item.name,mimeType:item.mimeType,size:item.size,storagePath,storageBucket:"arthur-anexos"}};
      }));
      const attachments=preparedUploads.map(item=>item.attachment);
      const savedUserTurn = await supabase.from("arthur_mensagens").upsert({
        usuario_id: userId, conversa_id: conversationId, request_id: requestId, papel: "user", conteudo: prompt,
        anexo: selectedReply ? {tipo:"resposta_vinculada",resposta:selectedReply,arquivos:attachments} : (attachments.length ? attachments : null)
      }, { onConflict: "request_id,papel", ignoreDuplicates: true });
      const savedConversation = await supabase.from("arthur_conversas").upsert({
        id: conversationId, usuario_id: userId, titulo: conversationTitle, pasta: folderName, atualizado_em: new Date().toISOString()
      }, { onConflict: "id" });
      if (savedUserTurn.error || savedConversation.error) {
        throw new Error("Não consegui salvar a mensagem completa no histórico. O texto foi mantido no campo para você tentar novamente.");
      } else {
        setConversations((old) => old.map((item) => item.id === conversationId ? { ...item, titulo: conversationTitle, atualizado_em: new Date().toISOString() } : item));
      }
      const response=await fetch("/api/chat-jobs",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},
        body:JSON.stringify({id:requestId,payload:{conversationId,conversationTitle,folder:folderName,message:messageStoragePath?"Texto extenso enviado":prompt,messageStoragePath:messageStoragePath||undefined,history:previous,attachments,replyRequestId:selectedReply?.requestId,modelChoice,outputMode:outputMode || (parseSlash(prompt).command==="pdf" || (parseSlash(prompt).command==="varredura" && /\bpdf\b/i.test(prompt))?"pdf":"") || (/\b(?:gerar|gere|crie|criar|faça|fazer|mande|enviar|envie|relatório|relatorio)\b/i.test(prompt) && /\bpdf\b/i.test(prompt) ? "pdf" : "")}})});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"Não consegui iniciar a consulta.");
      if(editRequest){
        await supabase.from("arthur_mensagens").delete().eq("conversa_id",conversationId).eq("request_id",editRequest).eq("papel","user");
        setEditRequest("");
      }
      setActiveJob(requestId);setOutputMode("");
    } catch(e) {
      setError(e.message||"Não consegui iniciar a consulta.");
      setMessages(old=>old.filter(m=>m!==userMessage));
      setText(prompt);setSlash("");setFiles(upload);setReplyTo(selectedReply);setJobStarted(null);setBusy(false);
    }
  }

  useEffect(()=>{
    if(!conversationId)return;
    let alive=true, timer;
    async function poll(){
      try {
        const {data:sessionData}=await supabase.auth.getSession();
        const token=sessionData?.session?.access_token;
        if(!token || !alive)return;
        const {data:job,error}=await supabase.from("arthur_chat_jobs").select("id,status,progresso,erro,payload,iniciado_em,criado_em,atualizado_em")
          .eq("conversa_id",conversationId).in("status",["queued","running","complete","cancelled","error"])
          .order("criado_em",{ascending:false}).limit(1).maybeSingle();
        if(!alive)return;
        if(error){timer=setTimeout(poll,4000);return;}
        if(job && ["queued","running"].includes(job.status)){
          if(Date.now()-Date.parse(job.atualizado_em||job.criado_em)>330000){
            await fetch("/api/chat-jobs",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({id:job.id,action:"expire"})});
            timer=setTimeout(poll,1500);return;
          }
          setJobStarted(previous=>previous||job.iniciado_em||job.criado_em);setActiveJob(job.id);setActiveScan(chatCommand(job.payload?.message||"").command==="varredura");setBusy(true);reportProgress(job.progresso);
          if(job.status==="queued") void fetch("/api/chat-jobs",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({id:job.id,action:"resume"})});
          timer=setTimeout(poll,2000);return;
        }
        if(job && activeJob===job.id){
          if(job.status==="error")setError(job.erro||"A consulta não foi concluída.");
          if(job.status==="complete")await loadConversationMessages(conversationId);
          setActiveJob("");setActiveScan(false);setJobStarted(null);setBusy(false);setProgress("");setProgressSteps([]);setProgressOpen(false);
        }
      } catch {if(alive){timer=setTimeout(poll,4000);return;}}
    }
    void poll();
    return ()=>{alive=false;clearTimeout(timer);};
  },[conversationId,activeJob,loadConversationMessages]);

  async function stopAndEdit(){
    if(!activeJob)return;
    const {data}=await supabase.auth.getSession();
    const r=await fetch("/api/chat-jobs",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+data.session?.access_token},body:JSON.stringify({id:activeJob,action:"cancel"})});
    if(!r.ok){setError("Não consegui pausar. Tente novamente.");return;}
    const {data:job}=await supabase.from("arthur_chat_jobs").select("payload").eq("id",activeJob).maybeSingle();
    const prompt=job?.payload?.message||"";
    const existing=(job?.payload?.attachments||[]).map(a=>({name:a.filename,mimeType:a.mimeType,storagePath:a.storagePath,storageBucket:a.storageBucket,size:a.size}));
    setText(prompt);setFiles(existing);setEditRequest(activeJob);
    setMessages(old=>old.filter(m=>m.requestId!==activeJob && !(m.role==="user" && m.content===prompt && !m.requestId)));
    setActiveJob("");setJobStarted(null);setBusy(false);setProgress("");setProgressSteps([]);
  }

  async function goToResponse(requestId, targetConversation) {
    setSavedOpen(false); setMobileSidebarOpen(false);
    if (targetConversation !== conversationId) await openConversation(targetConversation);
    setJumpRequest(requestId);
  }
  const pinnedResponses = Object.entries(responseMeta).filter(([, value]) => value.pinned && value.conversationId === conversationId);
  const savedResponses = Object.entries(responseMeta).filter(([, value]) => value.saved).sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));

  async function hideCurrentChat(id) {
    if(id!==conversationId) return;
    const available=conversations.filter(c=>c.id!==id && !c.arquivado_em && !c.excluir_apos && (!lockFolder || (c.pasta||FOLDERS[0])===initialFolder));
    const next=available.find(c=>(c.pasta||FOLDERS[0])===selectedFolder) || available[0];
    if(next) await openConversation(next.id);
    else await createConversation(lockFolder ? initialFolder : (selectedFolder===ALL_FOLDERS ? FOLDERS[0] : selectedFolder));
  }
  function forgetChat(id) {
    forgetLocalConversation(responseUserId,id);
    setResponseMeta(old=>Object.fromEntries(Object.entries(old).filter(([,v])=>v.conversationId!==id)));
  }
  const org=useChatOrganization({conversations,setConversations,onHide:hideCurrentChat,onDeleted:forgetChat,warn:setHistoryWarning,ready:orgReady});
  const scopedConversations=conversations.filter(item=>!item.excluir_apos && (lockFolder
    ? (item.pasta||FOLDERS[0])===initialFolder
    : selectedFolder===ALL_FOLDERS || (item.pasta||FOLDERS[0])===selectedFolder));
  const visibleConversations=scopedConversations.filter(c=>!c.arquivado_em).sort((a,b)=>Number(!!b.fixado_em)-Number(!!a.fixado_em));
  const archivedConversations=scopedConversations.filter(c=>c.arquivado_em).sort((a,b)=>Number(!!b.fixado_em)-Number(!!a.fixado_em));
  function renderChatRow(item) {
    return <div key={item.id} className={`chat-row ${item.id===conversationId?"active":""}`}>
      {editingId===item.id ? <div className="rename-row">
        <input aria-label="Nome do chat" autoFocus value={editingTitle} maxLength={100} onChange={event=>setEditingTitle(event.target.value)}
          onKeyDown={event=>{if(event.key==="Enter") saveConversationTitle(item.id); if(event.key==="Escape") setEditingId("");}} />
        <button type="button" title="Salvar nome" onClick={()=>saveConversationTitle(item.id)}>✓</button>
      </div> : <>
        <button type="button" title={item.titulo} onClick={()=>openConversation(item.id)} className="chat-item" disabled={(busy&&!activeJob)||switching}>
          {item.fixado_em && <ChatPinMark />}{item.titulo||"Nova conversa"}
        </button>
        <ChatActions chat={item} org={org} disabled={(busy&&!activeJob)||switching||!orgReady}
          onRename={chat=>{setEditingId(chat.id);setEditingTitle(chat.titulo||"");}}
          onSearch={async chat=>{if(await openConversation(chat.id)) setFindOpen(true);}} />
      </>}
    </div>;
  }

  const activeFolder=artMode?"🎨 Conferência de Artes":selectedFolder===ALL_FOLDERS
    ?(conversations.find(c=>c.id===conversationId)?.pasta||FOLDERS[0]):selectedFolder;
  return (
    <Shell titulo={titulo} sub={subtitulo} mobileCompact>
      <ChatOrganizationStyles />
      <style jsx global>{`.chat-sidebar .folder-item{flex:0 0 auto}
.chat-sidebar .folder-list{min-height:0;flex:0 1 auto}
.chat-sidebar .chat-list{min-height:0;flex:1}
.chat-sidebar .chat-row{display:flex;align-items:center;gap:3px;flex:0 0 auto;border-radius:8px}
.chat-sidebar .chat-row.active{background:#222329}
.chat-sidebar .chat-item{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;border:0;border-radius:8px;background:transparent;color:#b8b9c1;padding:9px 10px;cursor:pointer;font:inherit;font-size:12.5px}
.chat-sidebar .chat-item:hover{background:#202127}
.chat-sidebar .chat-row.active .chat-item{color:#f4f4f6}
.chat-sidebar .rename-row{display:flex;width:100%;gap:4px;padding:3px}
.chat-sidebar .rename-row input{min-width:0;flex:1;background:#191a20;color:#f2f2f5;border:1px solid #444650;border-radius:7px;padding:7px;font:inherit;font-size:12px}
html[data-theme="light"] .chat-sidebar .chat-row.active{background:#eceef2}
html[data-theme="light"] .chat-sidebar .chat-item{color:#555761}
html[data-theme="light"] .chat-sidebar .chat-row.active .chat-item{color:#202127}`}</style>
      {org.dialog}{org.notices}
      <div className={"agent-layout " + (artMode ? "art-layout " : "")+(sidebarCollapsed?"folders-collapsed":"")}>
        {mobileSidebarOpen ? <button type="button" className="mobile-sidebar-overlay" aria-label="Fechar histórico" onClick={() => setMobileSidebarOpen(false)} /> : null}
        <aside className={"chat-sidebar " + (mobileSidebarOpen ? "mobile-visible" : "")} aria-hidden={sidebarCollapsed||undefined} inert={sidebarCollapsed?"":undefined}>
          <button type="button" className="saved-responses-button" onClick={() => setSavedOpen(!savedOpen)} aria-expanded={savedOpen}>🔖 Mensagens salvas {savedResponses.length ? `(${savedResponses.length})` : ""}</button>
          {savedOpen && <div className="saved-response-list">
            {savedResponses.length ? savedResponses.map(([id, value]) => <button type="button" key={id} onClick={() => goToResponse(id, value.conversationId)} disabled={busy || switching}>
              <strong>{conversations.find((item) => item.id === value.conversationId)?.titulo || "Conversa salva"}</strong><small>{savedSnippets[id] || "Abrir resposta"}</small>
            </button>) : <small>Nenhuma mensagem salva ainda.</small>}
          </div>}
          <button type="button" className={"new-chat " + (artMode ? "art-new-chat" : "")} onClick={() => createConversation()} disabled={busy || switching}>{artMode ? "＋ Nova conferência" : "＋ Nova conversa"}</button>
          {!lockFolder ? <><div className="chat-list-label">Pastas</div>
          <div className="folder-list">
            <button type="button" className={`folder-item ${selectedFolder === ALL_FOLDERS ? "active" : ""}`} onClick={() => chooseFolder(ALL_FOLDERS)} disabled={busy || switching}>Todas as pastas</button>
            {[...FOLDERS, ...customFolders].map((folderName) => <button key={folderName} type="button" className={`folder-item ${selectedFolder === folderName ? "active" : ""}`} onClick={() => chooseFolder(folderName)} disabled={busy || switching}>{folderName}</button>)}
            <button type="button" className={`folder-item ${selectedFolder===BUSCA_PASTA?"active":""}`} onClick={()=>chooseFolder(BUSCA_PASTA)} disabled={busy||switching}>{BUSCA_PASTA}</button>
          </div></> : <div className="chat-list-label">Histórico de conferências</div>}
          {!lockFolder && <div className="chat-list-label">Seus chats</div>}
          <div className="chat-list">
            {visibleConversations.map(renderChatRow)}
            {!visibleConversations.length && <div className="empty-chats">Nenhum chat ativo nesta pasta.</div>}
            <button type="button" className="org-section-toggle" onClick={()=>setShowArchived(v=>!v)} aria-expanded={showArchived}>
              {showArchived?"▴":"▾"} Arquivados ({archivedConversations.length})
            </button>
            {showArchived && (archivedConversations.length ? archivedConversations.map(renderChatRow) : <div className="empty-chats">Nenhum chat arquivado nesta pasta.</div>)}
          </div>
        </aside>
        <section className={"chat-panel " + (artMode ? "art-panel" : "")} onDragEnter={dragEnter} onDragOver={dragOver} onDragLeave={dragLeave} onDrop={dropFiles}>
          {draggingFiles && <div className="drop-overlay" role="status"><strong>Solte para anexar ao rascunho</strong><span>O envio acontece só ao clicar em Enviar · até 10 arquivos de 15 MB</span></div>}
          <div className="desktop-chat-context" ref={desktopPickerRef}>
            <SidebarToggle className="chat-sidebar-toggle"/>
            <button type="button" className="desktop-folder-picker" aria-label={"Pasta atual: "+activeFolder}
              aria-expanded={desktopPickerOpen} onClick={()=>!lockFolder&&setDesktopPickerOpen(v=>!v)} disabled={busy||switching}>
              <span>{activeFolder}</span>{!lockFolder&&<span aria-hidden="true">⌄</span>}
            </button>
            {desktopPickerOpen&&!lockFolder&&<div className="desktop-folder-menu" aria-label="Selecionar pasta do chat">
              {[...FOLDERS,...customFolders].map(folder=><button key={folder} type="button"
                className={folder===activeFolder?"selected":""} onClick={()=>{setDesktopPickerOpen(false);void chooseFolder(folder);}}>{folder}</button>)}
            </div>}
          </div>
          <div className="mobile-chat-bar">
            <button type="button" className="mobile-history-button" onClick={() => { setMobileModulePickerOpen(false); setMobileSidebarOpen(true); }} aria-label="Abrir histórico de conversas"><span aria-hidden="true">☰</span></button>
            <div className="mobile-picker-wrap">
              <button type="button" className="mobile-module-picker" onClick={() => setMobileModulePickerOpen((open) => !open)} aria-expanded={mobileModulePickerOpen} aria-label="Escolher pasta do chat">{activeFolder} <span aria-hidden="true">⌄</span></button>
              {mobileModulePickerOpen && !artMode && <div className="mobile-module-menu" role="menu">
                <button type="button" className="mobile-module-option new-option" onClick={() => createConversation()} disabled={busy || switching}>＋ Nova conversa</button>
                {[...FOLDERS, ...customFolders].map((folderName) => <button key={folderName} type="button" role="menuitem" className={`mobile-module-option ${selectedFolder === folderName ? "selected" : ""}`} onClick={() => chooseFolder(folderName)} disabled={busy || switching}>{folderName}</button>)}
                <button type="button" className={`mobile-module-option ${selectedFolder===BUSCA_PASTA?"selected":""}`} onClick={()=>chooseFolder(BUSCA_PASTA)} disabled={busy||switching}>{BUSCA_PASTA}</button>
                <a className="mobile-module-option" href="/memoria" onClick={()=>setMobileModulePickerOpen(false)}>🧠 Memória</a>
              </div>}
            </div>
            <button type="button" className="mobile-new-chat" onClick={() => createConversation()} disabled={busy || switching} aria-label={artMode ? "Nova conferência" : "Nova conversa"}>＋</button>
          </div>
          {selectedFolder===BUSCA_PASTA ? <BuscarArthur/> : <>
          {selectedFolder === "📥 Pré-lançamento" && <div className="pre-chat-intro">
            <div><strong>📥 Pré-lançamento</strong><p>Converse com Arthur para preparar lançamentos de qualquer módulo. Confira a proposta e confirme quando estiver pronto.</p></div>
            <a href={preLink(null)}>Ver propostas</a>
          </div>}
          {artMode && <div className="art-overview">
            <div className="art-overview-heading"><span className="art-icon">✦</span><div><strong>Bancada de Conferência Mega Sul</strong><small>Envie até 3 arquivos para uma revisão técnica comparativa.</small></div></div>
            <div className="art-steps"><span><b>1</b> Arquivos e REF</span><i></i><span><b>2</b> Faca, medidas e impressão</span><i></i><span><b>3</b> Parecer final</span></div>
            <div className="art-legend"><span className="legend-title">Legenda do parecer</span><span><b className="dot red"></b> Erro crítico · não liberar</span><span><b className="dot yellow"></b> Atenção · confirmar</span><span><b className="dot green"></b> Conferido · corresponde</span></div>
          </div>}
          {artMode && <RegistrosSetor setor="arte" />}
          {historyWarning && <div className="history-warning" role="alert">{historyWarning}
            {chatLoadFailed && <button type="button" onClick={()=>{setSwitching(true);setHistoryWarning("");setChatReload(n=>n+1);}}>Tentar novamente</button>}
          </div>}
          {pendingSyncCount > 0 && <div className="history-warning"><a href={"/configuracoes/importar-historico?pendente=" + encodeURIComponent(conversationId)}>Sincronizar {pendingSyncCount} mensagens novas</a></div>}
          {pinnedResponses.length > 0 && <div className="pinned-responses">
            <strong>📌 Fixadas</strong>{pinnedResponses.map(([id]) => <button key={id} type="button" onClick={() => setJumpRequest(id)}>
              {String(messages.find((m) => m.requestId === id)?.content || "Resposta fixada").replace(/[*#]/g, "").slice(0, 65)}
            </button>)}
          </div>}
          {findOpen && selectedFolder!==BUSCA_PASTA && <ChatFind containerRef={scrollRef} messages={messages} renderStart={renderStart} renderEnd={renderEnd} onTarget={setFindTarget} onClose={()=>setFindOpen(false)}/>}
          <div ref={scrollRef} aria-live="polite" className="message-list" onScroll={handleMessageScroll} onWheel={interruptSmoothScroll} onTouchStart={interruptSmoothScroll}>
            {!artMode && !messages.length && <div className="mobile-empty-state"><div className="empty-mark">A</div><strong>Arthur 3.0</strong><span>Escolha por onde quer começar</span><div className="empty-actions"><button type="button" onClick={() => setMobileModulePickerOpen(true)}>Escolher pasta</button><button type="button" onClick={() => createConversation()}>＋ Novo chat</button></div></div>}
            {!findOpen && findTarget===null && messages.length>visibleCount&&<button type="button" className="older-messages" onClick={showOlder}>Carregar mensagens anteriores · {messages.length-visibleCount}</button>}
            {!findOpen && findTarget!==null && renderStart>0 && <button type="button" className="older-messages" onClick={()=>setFindTarget(Math.max(0,renderStart-1))}>Mensagens anteriores</button>}
            {messages.slice(renderStart,renderEnd).map((message, localIndex) => {
              const index=renderStart+localIndex;
              const artworkFailure = artMode && message.role === "assistant" && index > 0 && isArtworkProviderError(message.content);
              const artworkResult = artMode && message.role === "assistant" && index > 0 && !artworkFailure;
              return <div data-message-index={index} id={message.id!=null?"mensagem-"+message.id:message.role === "assistant" && message.requestId ? "response-" + message.requestId : undefined} key={`${conversationId}-${index}`} className={`message-entry ${message.role==="user"?"user-entry":"assistant-entry"}`}>
                <MessageTime value={message.timestamp} />
                <div className={`bubble ${message.role === "user" ? "user-bubble" : "assistant-bubble"} ${artworkResult ? "art-report" : ""} ${artworkFailure ? "art-failure" : ""}`}>
                {message.role === "assistant" && <ResponseThinking meta={{...(responseMeta[message.requestId] || {}),...(message.seconds!=null?{seconds:message.seconds}:{})}} />}
                {artworkResult && <div className="report-heading"><span>📋</span><strong>PARECER DA CONFERÊNCIA</strong><small>Arthur · Revisão técnica</small></div>}
                {artworkFailure && <div className="report-heading failure-heading"><span>⚠️</span><strong>CONSULTA NÃO CONCLUÍDA · SEM PARECER</strong></div>}
                {message.replyTo && <button type="button" className="reply-preview" onClick={()=>{
                  followBottom.current=false;setFindTarget(null);setJumpRequest(message.replyTo.requestId);
                }}><strong>↩ Arthur</strong><span>{message.replyTo.preview}</span></button>}
                <div className="chat-find-content">{message.role==="assistant" && String(message.content||"").startsWith("**Backup · Backup diário")
                  ? <BackupMessage content={message.content}/>
                  : message.role === "assistant" ? renderAssistantText(artworkFailure ? artworkDisplayContent(message.content) : message.content, /gr[aá]fic|barras|colunas|visualiza[cç][aã]o|plotar/i.test(previousPrompts[index] || "")) : (()=>{const parsed=parseSlash(message.content);return parsed.command?<><CommandBadge name={parsed.command}/> {parsed.request}</>:(artworkFailure ? artworkDisplayContent(message.content) : message.content);})()}</div>{message.attachments?.length ? <AttachmentPreviews files={message.attachments} /> : message.fileName ? <div className="file-name">📎 {message.fileName}</div> : null}
                {message.role === "assistant" && message.requestId && !message.requestId.startsWith("acao:") && <AcaoContextual requestId={message.requestId} />}
                {message.role === "assistant" && message.pdf && <PdfReportAttachment file={message.pdf} />}
                {message.role==="assistant" && chatCommand(previousPrompts[index]||"").command==="varredura" && <ScanDownload id={message.requestId} query={previousPrompts[index]||""} />}
                {message.role === "assistant" && message.requestId && <ResponseControls onReply={busy || switching ? undefined : ()=>selectReply(message)} content={message.content} outputMode={message.outputMode} conversationId={conversationId} requestId={message.requestId} onPdf={pdf=>setMessages(old=>old.map(m=>m.requestId===message.requestId && m.role==="assistant"?{...m,pdf,outputMode:"pdf"}:m))} meta={responseMeta[message.requestId] || {}} onChange={(patch) => updateResponseMeta(message.requestId, conversationId, patch)} />}
              </div>
              </div>;
            })}
            {!findOpen && findTarget!==null && renderEnd<messages.length && <button type="button" className="older-messages" onClick={()=>setFindTarget(renderEnd+35)}>Mensagens mais recentes</button>}
            {(busy || switching) && <div className={`working ${progressOpen ? "expanded" : ""}`} aria-live="polite">
              <span className="spinner" />
              <div className="working-content">
                <div className="working-topline"><strong>{switching ? "Abrindo conversa…" : <ThinkingClock start={jobStarted} />}</strong>{busy && <button type="button" className="progress-toggle" onClick={() => setProgressOpen((open) => !open)} aria-expanded={progressOpen} aria-label={progressOpen ? "Ocultar etapas da consulta" : "Ver etapas da consulta"}><span>{progressOpen ? "Ocultar etapas" : "Ver etapas"}</span><span className="progress-chevron">{progressOpen ? "⌃" : "⌄"}</span></button>}</div>
                {!switching && <ThinkingStage label={readableProgress(progress) || "Organizando a resposta"} />}
                {busy && activeScan && activeJob && <ScanDownload id={activeJob} query="" />} 
                {busy && progressOpen && <ol className="progress-details">{progressSteps.map((step, index) => <li className={index === progressSteps.length - 1 ? "step-current" : "step-done"} key={`${index}-${step}`}><span className="step-marker">{index === progressSteps.length - 1 ? <span className="step-pulse" /> : "✓"}</span><span>{readableProgress(step)}</span></li>)}</ol>}
              </div>
            </div>}
          </div>
          <div className={"composer " + (artMode ? "art-composer" : "")}>
            {showScrollDown && <button type="button" className="chat-scroll-down" onClick={scrollToLatest} aria-label="Ir para as mensagens mais recentes" title="Ir para o fim da conversa">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14m-6-6 6 6 6-6"/></svg>
            </button>}
            {files.length > 0 && <AttachmentPreviews files={files} onRemove={removeFile} disabled={busy || switching} />}
            <div className="composer-box" style={{position:"relative"}}>
            {replyTo && <div className="reply-composer"><div className="reply-preview"><strong>↩ Respondendo a Arthur</strong><span>{replyTo.preview}</span></div><button type="button" aria-label="Remover referência" onClick={()=>{setReplyTo(null);composerInput.current?.focus();}}>×</button></div>}
            <div style={{position:"relative"}}>
            {slashMatch&&slashItems.length>0&&<SlashPicker query={slashMatch[1]} index={slashIndex} onChoose={chooseSlash} onHover={setSlashIndex}/>}
            {slash&&<div style={{marginBottom:6}}><CommandBadge name={slash} onRemove={()=>{setSlash("");setOutputMode("");}}/></div>}
            <div className="voice-input">
            <textarea ref={composerInput} value={text} onPaste={async (e)=>{
              if(busy || switching) return;
              const pasted=Array.from(e.clipboardData?.files||[]);
              if(!pasted.length)return;
              e.preventDefault();
              
              await stageFiles(pasted);
            }} onKeyDown={e=>{
              if((e.ctrlKey||e.metaKey)&&e.key==="Enter"){e.preventDefault();if(!busy&&!switching)void send();return;}
              if(slashItems.length){
                if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();setSlashIndex(i=>(i+(e.key==="ArrowDown"?1:slashItems.length-1))%slashItems.length);return;}
                if(e.key==="Enter"||e.key==="Tab"){e.preventDefault();chooseSlash(slashItems[slashIndex%slashItems.length].name);return;}
                if(e.key==="Escape"){setSlashDismissed(true);return;}
              }
            }} onChange={(e) => {setText(e.target.value);setSlashIndex(0);setSlashDismissed(false);}} placeholder={artMode ? "Ex.: Confira se a arte corresponde à REF, à faca e ao gabarito. Aponte erros e diga se pode liberar." : "Ex.: Quais contas a receber da Grendene aparecem na última fotografia?"} rows={3} disabled={busy || switching} />
            </div>
            </div>
            {listening && <div role="status">Gravando… toque no microfone para parar.</div>}
            {transcribing && <div role="status">Transcrevendo áudio…</div>}
            {micError && <label className="audio-fallback">Gravar ou escolher áudio do dispositivo<input type="file" accept="audio/*" capture="user" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (!file) return; if (file.size > 4 * 1024 * 1024) { setMicError("Áudio acima de 4 MB."); return; } const type = /\.(m4a|mp4)$/i.test(file.name) ? "audio/mp4" : (file.type || "audio/webm").split(";")[0]; audioRef.current = new Blob([file], { type }); void transcribeAudio(); }} /></label>}
            {micError && audioRef.current && <button type="button" onClick={transcribeAudio} disabled={transcribing}>Tentar transcrever novamente</button>}
            {micError && <div role="alert" className="error-text">{micError}</div>}
            {error && <div role="alert" className="error-text">{error}</div>}
            {outputMode && <div className="output-mode-chip">✦ {outputMode==="pdf"?"Gerar PDF":"Gerar imagem"} <button type="button" onClick={()=>setOutputMode("")} aria-label="Remover comando">×</button></div>}
            <div className="composer-actions">
              <ChatCreateMenu onAttach={()=>fileRef.current?.click()} artMode={artMode} onSelect={setOutputMode} onCommand={name=>{setSlash(name);if(name==="pdf")setOutputMode("pdf");}} disabled={busy||switching} latest={[...messages].reverse().find(m=>m.role==="assistant")?.content||""} />
              <input id="arthur-attachment" ref={fileRef} type="file" accept={artMode ? "image/png,image/jpeg,image/webp,application/pdf" : "image/png,image/jpeg,image/webp,application/pdf,.txt,.md,.csv,.docx,.xlsx,.zip"} multiple onChange={selectFile} disabled={busy || switching} />
              <span className="composer-spacer"/>
              <ChatModelPicker currentModel={[...messages].reverse().find(m=>m.role==="assistant"&&m.modelUsed)?.modelUsed} value={modelChoice} onChange={changeModel} disabled={busy||switching}/>
              <button type="button" className={"voice-button " + (listening ? "recording" : "")} aria-label={listening ? "Parar gravação" : "Gravar e transcrever"} title={listening ? "Parar gravação" : "Gravar e transcrever"} aria-pressed={listening} disabled={busy || switching || transcribing || micStarting} onClick={toggleMicrophone}>
                {listening ? <span aria-hidden="true">■</span> : <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/></svg>}
              </button>
              <button type="button" className={"send-button "+(busy?"stop-button":"")} aria-label={busy?"Parar e editar":"Enviar mensagem"} title={busy?"Parar e editar":"Enviar mensagem"} onClick={()=>busy?void stopAndEdit():void send()} disabled={busy?!activeJob:preparingFiles||switching||listening||transcribing||micStarting||(!text.trim()&&!files.length&&!slash)}>
                {busy?<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="3" width="10" height="10" rx="2" fill="currentColor"/></svg>:<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6"/></svg>}
              </button>
            </div>
            </div>
            <div className="footer-note">Até 10 arquivos de 15 MB cada · Enter cria um parágrafo · Ctrl/⌘ + Enter envia</div>
          </div>
          </>}
        </section>
      </div>
      <style jsx>{`
        @media(min-width:761px){.agent-layout{transition:grid-template-columns .25s ease,gap .25s ease}.agent-layout.folders-collapsed{grid-template-columns:0 minmax(0,1fr);gap:0}.folders-collapsed .chat-sidebar{visibility:hidden;pointer-events:none;padding:0;border-width:0;overflow:hidden;transition:visibility 0s .25s}.chat-sidebar{transition:padding .25s ease,visibility 0s}}
        .desktop-chat-context{display:flex;align-items:center;gap:8px}
        @media(prefers-reduced-motion:reduce){.agent-layout{transition:none!important}}
        .agent-layout{height:calc(100vh - 146px);min-height:540px;display:grid;grid-template-columns:252px minmax(0,1fr);gap:12px;color:#ececf1}
        .chat-sidebar,.chat-panel{min-height:0;border:1px solid #282a31;border-radius:14px;background:#111318;overflow:hidden}
        .saved-responses-button{border:0;background:transparent;color:inherit;text-align:left;padding:8px 10px;cursor:pointer;font:inherit;font-size:12px;margin-bottom:5px}
        .saved-response-list{display:flex;flex-direction:column;gap:4px;max-height:30%;overflow:auto;margin-bottom:8px}
        .saved-response-list button{display:flex;flex-direction:column;gap:3px;text-align:left;border:1px solid #8884;border-radius:8px;background:#8881;color:inherit;padding:8px;cursor:pointer;min-width:0}
        .saved-response-list strong,.saved-response-list small{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px}
        .saved-response-list small{opacity:.7;padding:3px}
        .pinned-responses{display:flex;align-items:center;gap:7px;overflow:auto;padding:8px 14px;border-bottom:1px solid #8884;font-size:11px;flex:none}
        .pinned-responses strong{white-space:nowrap}
        .pinned-responses button{max-width:230px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:#8882;color:inherit;border:1px solid #8884;border-radius:8px;padding:5px 8px;cursor:pointer;font:inherit}
        .chat-sidebar{display:flex;flex-direction:column;padding:12px;background:#101115}
        .new-chat{width:100%;text-align:left;background:#191a20;color:#ececf1;border:1px solid #30323a;border-radius:10px;padding:10px 12px;cursor:pointer;font:inherit;font-size:13px;transition:background .16s,border-color .16s}
        .new-chat:hover,.chat-item:hover,.folder-item:hover{background:#202127}
        .chat-list-label{margin:19px 9px 8px;color:#858792;font-size:10px;text-transform:uppercase;letter-spacing:.1em;font-weight:650}
        .pre-chat-intro{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 15px;border:1px solid #8884;border-radius:12px;margin:8px 0;font-size:13px}.pre-chat-intro p{margin:4px 0 0;opacity:.75}.pre-chat-intro a{white-space:nowrap;color:inherit;text-decoration:underline}
        .folder-list{overflow-y:auto;max-height:42%;display:flex;flex-direction:column;gap:2px}
        .folder-item{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;border:0;border-radius:8px;background:transparent;color:#b8b9c1;padding:8px 10px;cursor:pointer;font:inherit;font-size:12.5px;transition:background .16s,color .16s}
        .folder-item.active{background:#24252c;color:#f4f4f6}
        .folder-item:disabled,.chat-item:disabled,.new-chat:disabled,.edit-chat:disabled{opacity:.6;cursor:wait}
        .chat-list{overflow-y:auto;display:flex;flex-direction:column;gap:2px}
        .chat-row{display:flex;align-items:center;gap:3px;border-radius:8px;transition:background .16s}
        .chat-row.active{background:#222329}
        .chat-item{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;border:0;border-radius:8px;background:transparent;color:#b8b9c1;padding:9px 10px;cursor:pointer;font:inherit;font-size:12.5px}
        .chat-row.active .chat-item{color:#f4f4f6}
        .edit-chat,.rename-row button{border:0;border-radius:7px;background:transparent;color:#8e9099;padding:6px;cursor:pointer}
        .edit-chat:hover,.rename-row button:hover{background:#33343b;color:#fff}
        .rename-row{display:flex;width:100%;gap:4px;padding:3px}
        .rename-row input{min-width:0;flex:1;background:#191a20;color:#f2f2f5;border:1px solid #444650;border-radius:7px;padding:7px;font:inherit;font-size:12px}
        .empty-chats{padding:10px;color:#777984;font-size:12px;line-height:1.5}
        .chat-panel{display:flex;flex-direction:column;background:#111318;position:relative}
        .drop-overlay{position:absolute;inset:8px;z-index:20;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;border:2px dashed #6b9bff;border-radius:14px;background:rgba(22,35,60,.94);color:#eef4ff;text-align:center}
        .drop-overlay strong{font-size:18px}.drop-overlay span{font-size:13px;color:#bcccef}
        .history-warning{padding:10px 14px;background:#332b1b;color:#edd58e;border-bottom:1px solid #514429;font-size:12px}
        .older-messages{align-self:center;border:1px solid #8885;border-radius:20px;background:transparent;color:inherit;padding:7px 12px;cursor:pointer;font:inherit;font-size:12px}
        .message-list{flex:1;overflow-y:auto;padding:clamp(18px,3vw,34px);display:flex;flex-direction:column;gap:18px;scrollbar-color:#383a42 transparent;scrollbar-width:thin}
        .message-entry{display:flex;flex-direction:column;gap:3px;min-width:0;align-items:flex-start}
        .assistant-entry{align-self:center;width:min(820px,100%)}
        .user-entry{align-self:flex-end;width:fit-content;max-width:min(720px,82%)}
        .message-entry .bubble{max-width:100%}
        .thinking-clock{font-variant-numeric:tabular-nums}
        .bubble{max-width:min(820px,88%);white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.72;padding:9px 0;border:0;font-size:14px;color:#e4e4e8}
        .assistant-bubble{align-self:center;width:min(820px,100%);min-width:0;background:transparent;white-space:normal}
        .answer-paragraph{margin:0 0 12px;line-height:inherit}
        .answer-list{margin:6px 0 14px;padding-left:23px}
        .answer-list li{padding:2px 0}
        .answer-rule{border:0;border-top:1px solid #383a43;margin:16px 0}
        .formatted-heading{display:block;margin:15px 0 8px;font-size:1.05em}
        .user-bubble{align-self:flex-end;max-width:min(720px,82%);background:#24252b;color:#f2f2f4;border:1px solid #303139;border-radius:18px;padding:11px 16px;line-height:1.6}
        .file-name{color:#a7c6d4;font-size:12px;margin-top:7px}
        .working{align-self:center;width:min(820px,100%);display:flex;align-items:flex-start;gap:10px;color:#a7a8b1;padding:8px 0;font-size:12.5px}
        .working-content{min-width:0;flex:1}
        .working-topline{display:flex;align-items:center;gap:10px;min-height:24px}
        .working-topline strong{color:#d4d5dc;font-size:12px;font-weight:500;letter-spacing:.005em}
        .working-current{display:block;margin-top:2px;color:#8b8d97;font-size:11.5px;line-height:1.45}
        .progress-toggle{display:inline-flex;align-items:center;gap:5px;margin-left:auto;border:0;background:transparent;color:#8c8e98;padding:3px 4px;cursor:pointer;font-size:10.5px}
        .progress-toggle:hover{color:#d8d9df}
        .progress-chevron{font-size:15px;line-height:1}
        .progress-details{display:flex;flex-direction:column;gap:8px;margin:10px 0 2px;padding:0;list-style:none}
        .progress-details li{display:flex;align-items:flex-start;gap:8px;color:#92949d;font-size:11px;line-height:1.45}
        .progress-details li.step-current{color:#d0d1d7}
        .step-marker{width:16px;height:16px;flex:none;display:grid;place-items:center;border:1px solid #4a4c55;border-radius:50%;font-size:9px;color:#898b94}
        .step-current .step-marker{border-color:#777a84}
        .step-pulse{width:5px;height:5px;border-radius:50%;background:#c9cad1;animation:pulse 1.25s ease-in-out infinite}
        @keyframes pulse{50%{opacity:.3;transform:scale(.75)}}
        .spinner{width:15px;height:15px;border:2px solid #3b3d45;border-top-color:#d0d0d7;border-radius:50%;animation:spin .8s linear infinite;flex:none}
        @keyframes spin{to{transform:rotate(360deg)}}
        @media(prefers-reduced-motion:reduce){.spinner,.step-pulse{animation:none}}
        .audio-fallback{display:inline-flex;position:relative;cursor:pointer;text-decoration:underline;font-size:12px;padding:6px}.audio-fallback input{position:absolute;inset:0;opacity:0;width:100%;cursor:pointer}
        .voice-input{position:relative}.voice-input textarea{box-sizing:border-box;padding-right:48px!important}.voice-button{position:absolute;right:9px;bottom:10px;width:32px;height:32px;display:grid;place-items:center;border:0;border-radius:50%;background:transparent;color:#989aa5;cursor:pointer}.voice-button:hover{background:#30323a;color:#fff}.voice-button.recording{background:#b83a49;color:white}.voice-button:disabled{opacity:.5;cursor:wait}:global(html[data-theme="light"]) .voice-button{color:#535761}
        .chat-scroll-down{position:absolute;left:50%;top:0;transform:translate(-50%,-115%);display:grid;place-items:center;width:36px;height:36px;padding:0;border:1px solid #555863;border-radius:50%;background:#24262d;color:#e5e7eb;box-shadow:0 2px 8px #0003;cursor:pointer;z-index:4;transition:background .15s,box-shadow .15s}
        .chat-scroll-down:hover{background:#343740;box-shadow:0 3px 10px #0004}
        .chat-scroll-down:focus-visible{outline:2px solid #5697ed;outline-offset:3px}
        :global(html[data-theme="light"]) .chat-scroll-down{background:#fff;color:#34363d;border-color:#d9dce3;box-shadow:0 2px 8px #0002}
        @media(prefers-reduced-motion:reduce){.chat-scroll-down{transition:none}}
        .composer-box{border:1px solid #41434c;border-radius:22px;background:#202127;padding:10px 12px 9px;box-shadow:0 2px 8px #0002}
        .composer-box:focus-within{border-color:#646875}
        .composer-box .voice-input textarea{background:transparent!important;border:0!important;box-shadow:none!important;padding:5px 5px 8px!important;min-height:48px;max-height:28vh;resize:vertical;font-size:15px;line-height:1.5;color:inherit;width:100%;box-sizing:border-box}
        .composer-box .composer-actions{display:flex;align-items:center;gap:7px;margin:0}
        .composer-box .composer-spacer{flex:1;min-width:0}
        .composer-box .voice-button{position:static!important;display:grid!important;place-items:center;width:36px;height:36px;background:transparent;color:#a5a7b1;flex:none}
        .composer-box .voice-button.recording{background:#b83a49;color:white}
        .composer-box .send-button{display:grid;place-items:center;width:36px;height:36px;flex:none;margin:0;padding:0;border-radius:50%;background:#326bd6;color:white}
        .composer-box .send-button:disabled{opacity:.55;cursor:default}
        .composer-box .stop-button{background:#373b45;color:white}
        :global(html[data-theme="light"]) .composer-box{background:#fff;border-color:#d9dce3;color:#24262c;box-shadow:0 2px 7px #0000000b}
        :global(html[data-theme="light"]) .composer-box .stop-button{background:#353943;color:white}
        @media(max-width:760px){.composer-box{padding:8px 9px 7px;border-radius:19px}.composer-box .composer-actions{gap:4px}.composer-box .voice-input textarea{font-size:16px!important}.composer-box .send-button{width:36px;height:36px}.footer-note{display:none}}
        .composer{position:relative;z-index:2;border-top:1px solid #24252c;padding:13px clamp(14px,2vw,24px) 12px;background:#111318}
        textarea{width:100%;min-height:64px;resize:vertical;background:#1b1c22;color:#ededf0;border:1px solid #34363e;border-radius:16px;padding:14px 16px;font:inherit;font-size:13.5px;line-height:1.55;outline:none;transition:border-color .15s,box-shadow .15s}
        textarea:focus{border-color:#666874;box-shadow:0 0 0 2px #ffffff0b}
        textarea::placeholder{color:#777984}
        textarea:disabled{opacity:.7}
        .composer-actions{display:flex;gap:9px;align-items:center;margin-top:9px}
        .composer-actions input{max-width:70%}
        .send-button{margin-left:auto;background:#ececf0;color:#191a1e;border:0;border-radius:9px;padding:9px 15px;cursor:pointer;font:inherit;font-size:12.5px;font-weight:600;transition:opacity .15s,transform .15s}
        .send-button:hover:not(:disabled){opacity:.88;transform:translateY(-1px)}
        .send-button:disabled{opacity:.45;cursor:wait}
        .attached-file{font-size:13px;color:#d2e3dc;margin-bottom:8px}
        .attached-file button{margin-left:8px}
        .footer-note{color:#777984;font-size:11px;margin-top:8px}
        .error-text{color:#ff9b9b;margin-top:7px;font-size:12.5px}
        .attached-files{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:9px}
        .attached-file{display:flex;align-items:center;gap:8px;font-size:12px;color:#d7e7df;margin-bottom:0;padding:7px 10px;border:1px solid #3a4641;border-radius:9px;background:#191d1c}
        .attached-file span{color:#898b94}
        .attached-file button{margin-left:4px;border:0;background:transparent;color:#b6b7be;cursor:pointer;font-size:11px}
        .attach-button{display:inline-flex;align-items:center;min-height:34px;padding:7px 10px;border:1px solid #34363e;border-radius:9px;color:#d3d3d9;background:#191a20;cursor:pointer;font-size:12px;transition:background .15s}
        .attach-button:hover{background:#24252b}
        .composer-actions input[type=file]{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
        .art-overview{padding:15px 18px;border-bottom:1px solid #292b32;background:#15171c}
        .art-overview-heading{display:flex;align-items:center;gap:11px}
        .art-icon{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:#24282a;color:#8bdac5;font-size:20px}
        .art-overview-heading strong{display:block;font-size:14px;color:#f0f0f3;font-weight:600}
        .art-overview-heading small{display:block;margin-top:4px;color:#a1a2aa;font-size:11.5px}
        .art-steps{display:flex;align-items:center;gap:10px;margin:13px 0;color:#c4c5cb;font-size:10.5px}
        .art-steps span{display:flex;align-items:center;gap:6px;white-space:nowrap}
        .art-steps b{display:grid;place-items:center;width:18px;height:18px;border-radius:50%;background:#292d30;color:#b5e7db;font-size:10px}
        .art-steps i{height:1px;min-width:16px;flex:1;background:#36383f}
        .art-legend{display:flex;flex-wrap:wrap;gap:8px 15px;align-items:center;border-top:1px solid #2a2c32;padding-top:10px;color:#b8b9c1;font-size:10.5px}
        .legend-title{color:#858791;text-transform:uppercase;letter-spacing:.07em;font-size:9px;font-weight:650}
        .dot{display:inline-block;width:8px;height:8px;margin-right:5px;border-radius:50%}
        .dot.red{background:#ef7779}
        .dot.yellow{background:#efc66d}
        .dot.green{background:#60c89b}
        .art-report{max-width:min(900px,100%);align-self:center;background:#171a20;border:1px solid #303640;border-radius:14px;padding:15px 17px;box-shadow:none}
        .art-failure{max-width:min(900px,100%);align-self:center;background:#241d20;border:1px solid #5d3b40;border-radius:14px;padding:15px 17px;color:#f5d7d9}
        .failure-heading{color:#f1a3a5;border-bottom-color:#473237}
        .report-heading{display:flex;align-items:center;gap:8px;margin:-1px 0 10px;padding-bottom:9px;border-bottom:1px solid #303640;color:#d4e1e4}
        .report-heading strong{font-size:10px;letter-spacing:.08em;font-weight:650}
        .report-heading small{margin-left:auto;color:#9298a2;font-size:10.5px}
        .art-composer{background:#111318}
        .art-composer textarea{min-height:76px;border-color:#34363e}
        .art-new-chat{border-color:#3a3c43;background:#1c1d22}
        .art-panel .message-list{gap:14px}
        .agent-layout button:focus-visible,.agent-layout input:focus-visible,.agent-layout textarea:focus-visible,.attach-button:focus-visible{outline:2px solid #9a9ca8;outline-offset:2px}
        .desktop-chat-context{position:relative;flex:none;display:flex;align-items:center;padding:8px 13px;border-bottom:1px solid #282a31;z-index:5}
        .desktop-folder-picker{display:inline-flex;align-items:center;gap:7px;border:0;background:transparent;color:inherit;font:inherit;font-size:13px;font-weight:600;padding:5px 7px;border-radius:7px;cursor:pointer}
        .desktop-folder-picker:hover,.desktop-folder-menu button:hover,.desktop-folder-menu button.selected{background:#8882}
        .desktop-folder-picker span+span{opacity:.65}
        .desktop-folder-menu{position:absolute;top:calc(100% - 3px);left:13px;min-width:235px;max-height:55vh;overflow:auto;background:#1b1d24;color:#eee;border:1px solid #444650;border-radius:12px;box-shadow:0 10px 30px #0005;padding:5px}
        .desktop-folder-menu button{display:block;width:100%;text-align:left;border:0;background:transparent;color:inherit;padding:9px;border-radius:7px;font:inherit;font-size:13px;cursor:pointer}
        :global(html[data-theme="light"]) .desktop-folder-menu{background:#fff;color:#25262c;border-color:#dedfe4}
        :global(html[data-theme="light"]) .desktop-chat-context{border-color:#e2e4e8}
        .mobile-chat-bar,.mobile-sidebar-overlay{display:none}
        .mobile-module-menu,.mobile-empty-state{display:none}
        .mobile-picker-wrap{position:relative;flex:1;min-width:0;display:flex;justify-content:center}
        .mobile-module-picker{max-width:min(62vw,300px);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .mobile-module-option{width:100%;display:block;text-align:left;padding:11px 12px;border:0;border-radius:8px;background:transparent;color:#e8e8ec;font-size:13px}
        .mobile-module-option:hover,.mobile-module-option.selected{background:#24252b}
        .mobile-module-option.new-option{border-bottom:1px solid #34363e;border-radius:0;margin-bottom:5px;color:#b5e7db}
        .empty-mark{width:42px;height:42px;display:grid;place-items:center;border-radius:14px;background:#1c2927;color:#a8ebd7;font-size:25px;font-weight:650}
        @media(max-width:900px){.agent-layout{grid-template-columns:220px minmax(0,1fr);gap:9px}}
        @media(max-width:900px){.agent-layout{grid-template-columns:220px minmax(0,1fr);gap:9px}}
        @media(max-width:760px){
          .desktop-chat-context{display:none}
          .voice-input{display:block;min-width:0;width:100%}.voice-input .voice-button{display:grid!important;place-items:center;z-index:2;right:8px;bottom:10px;width:38px;height:38px;background:var(--panel-soft,#292b32);color:var(--text,#eee)}.voice-input textarea{padding-right:54px!important}
          .agent-layout{position:relative;display:block;width:100%;height:calc(100dvh - 150px);min-height:360px;max-height:calc(100dvh - 125px);grid-template-columns:1fr;grid-template-rows:minmax(0,1fr);gap:0;overflow:visible}
          .chat-sidebar{display:none;position:fixed;left:8px;top:max(58px,env(safe-area-inset-top));bottom:max(10px,env(safe-area-inset-bottom));width:min(88vw,320px);max-height:none;height:auto;padding:10px;z-index:41;border-radius:13px;box-shadow:0 18px 50px #0008}
          .chat-sidebar.mobile-visible{display:flex}
          .mobile-sidebar-overlay{display:block;position:fixed;inset:0;z-index:40;border:0;background:#0008;backdrop-filter:blur(2px)}
          .chat-panel{width:100%;height:100%;min-width:0;border-radius:12px}
          .mobile-chat-bar{height:44px;flex:none;display:flex;align-items:center;gap:8px;padding:0 9px;border-bottom:1px solid #282a31;background:#111318}
          .mobile-chat-bar button{height:31px;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid #34363e;border-radius:8px;background:#191a20;color:#e5e5e9;padding:0 9px;font-size:11px}
          .mobile-chat-bar .mobile-history-button{flex:none}
          .mobile-chat-bar .mobile-history-button{width:34px;padding:0;font-size:17px;border:0;background:transparent}
          .mobile-picker-wrap{flex:1;display:flex;justify-content:flex-start;min-width:0}
          .mobile-chat-bar .mobile-module-picker{max-width:min(60vw,300px);height:34px;display:flex;gap:7px;align-items:center;justify-content:center;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;background:transparent;border:0;color:var(--text);font-size:13px;font-weight:600;padding:0 8px}
          .mobile-chat-bar .mobile-module-picker span{color:var(--muted);font-size:16px}
          .mobile-module-menu{display:block;position:absolute;top:calc(100% + 7px);left:50%;transform:translateX(-50%);width:min(88vw,340px);max-height:min(60dvh,430px);overflow:auto;z-index:60;padding:7px;background:#17181e;border:1px solid #383a42;border-radius:14px;box-shadow:0 18px 52px #0009}
          .mobile-module-option{padding:11px 12px;border-radius:9px;color:#ececf1;text-align:left;font-size:13px}
          .mobile-module-option:hover,.mobile-module-option.selected{background:#24252b}
          .mobile-module-option.new-option{border-bottom:1px solid #34363e;border-radius:0;margin-bottom:5px;color:#b5e7db}
          .mobile-empty-state{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px;text-align:center;color:var(--text);padding:20px}
          .mobile-empty-state strong{font-size:20px;font-weight:600;letter-spacing:-.02em}
          .mobile-empty-state>span{color:var(--muted);font-size:13px}
          .empty-mark{width:46px;height:46px;display:grid;place-items:center;border-radius:15px;background:#1c2927;color:#a8ebd7;font-size:27px;font-weight:650;margin-bottom:3px}
          .empty-actions{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:10px}
          .empty-actions button{min-height:40px;padding:0 14px;border:1px solid #34363e;border-radius:999px;background:#191a20;color:#e6e6ea;font-size:12px}
          .message-list{min-height:0;padding:18px 14px;gap:16px;overscroll-behavior:contain}
          .bubble{font-size:15px;line-height:1.7}
          .user-entry{max-width:90%}
          .user-bubble{max-width:90%;padding:10px 14px}
          .footer-note{font-size:9px;line-height:1.3}
          .mobile-chat-bar .mobile-new-chat{width:32px;padding:0;font-size:19px}
          .message-list{min-height:0;padding:12px 11px;gap:12px;overscroll-behavior:contain}
          .bubble{width:100%;max-width:100%;font-size:13.5px;line-height:1.62;padding:5px 0}
          .assistant-bubble{width:100%;max-width:100%;align-self:stretch}
          .user-entry{max-width:91%}
          .assistant-entry{align-self:stretch;width:100%}
          .user-bubble{width:auto;max-width:91%;align-self:flex-end;padding:9px 12px;border-radius:16px}
          .working{width:100%;font-size:11.5px;padding:8px 2px;gap:9px}
          .working-topline strong{font-size:11px}
          .working-current{font-size:10.5px}
          .progress-toggle{font-size:10px}
          .progress-details{gap:7px;margin-top:8px}
          .progress-details li{font-size:10.5px}
          .composer{flex:none;padding:8px 9px calc(8px + env(safe-area-inset-bottom));}
          .composer textarea{width:100%;min-height:62px;max-height:132px;resize:vertical;padding:11px 12px;border-radius:14px;font-size:16px;line-height:1.45}
          .composer-actions{display:flex;flex-wrap:nowrap;gap:7px;align-items:center;margin-top:7px}
          .attach-button{min-width:0;max-width:calc(100% - 88px);height:34px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding:7px 9px;font-size:10.5px}
          .send-button{flex:none;min-width:70px;height:34px;padding:7px 11px;font-size:11px}
          .composer-actions input{display:none}
          .footer-note{font-size:9.5px;line-height:1.35;margin-top:6px;overflow-wrap:anywhere}
          .attached-files{max-height:78px;overflow-y:auto;margin-bottom:6px}
          .attached-file{max-width:100%;font-size:10px}
          .art-overview{padding:9px 10px}
          .art-overview-heading{gap:8px}
          .art-icon{width:28px;height:28px;font-size:17px}
          .art-overview-heading strong{font-size:11.5px}
          .art-overview-heading small{font-size:9.5px}
          .art-steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:9px 0;font-size:8.5px;line-height:1.3}
          .art-steps span{white-space:normal;align-items:flex-start;gap:4px}
          .art-steps b{width:16px;height:16px;flex:none}
          .art-steps i{display:none}
          .art-legend{gap:5px 8px;padding-top:7px;font-size:8.5px}
          .legend-title{width:100%;font-size:8px}
          .art-report,.art-failure{width:100%;max-width:100%;padding:11px;border-radius:11px}
          .report-heading{gap:5px;margin-bottom:7px;padding-bottom:7px}
          .report-heading strong{font-size:9px}
          .report-heading small{font-size:9px}
          .visual-block{width:100%;min-width:0}
          .bar-chart-card{padding:10px}
          .table-wrap{max-width:100%}
          .assistant-table{font-size:10px}
          .assistant-table th,.assistant-table td{padding:7px 8px;min-width:70px}
          .assistant-table th:first-child,.assistant-table td:first-child{min-width:92px}
          .chart-scroll{max-width:100%}
        }


        :global(html[data-theme="light"]) .chat-sidebar,:global(html[data-theme="light"]) .chat-panel{background:#fff;border-color:#e2e4e8;color:#24252b}
        :global(html[data-theme="light"]) .chat-sidebar{background:#fbfbfc}
        :global(html[data-theme="light"]) .new-chat,:global(html[data-theme="light"]) .attach-button{background:#f5f6f8;color:#34363e;border-color:#dfe1e6}
        :global(html[data-theme="light"]) .folder-item,:global(html[data-theme="light"]) .chat-item{color:#555761}
        :global(html[data-theme="light"]) .folder-item.active,:global(html[data-theme="light"]) .chat-row.active{background:#eceef2;color:#202127}
        :global(html[data-theme="light"]) .chat-row.active .chat-item{color:#202127}
        :global(html[data-theme="light"]) .assistant-bubble,:global(html[data-theme="light"]) .working{color:#292a30}
        :global(html[data-theme="light"]) .working-topline strong{color:#4a4c54}
        :global(html[data-theme="light"]) .working-current,:global(html[data-theme="light"]) .progress-details li{color:#73757e}
        :global(html[data-theme="light"]) .progress-details li.step-current{color:#3b3d44}
        :global(html[data-theme="light"]) .progress-toggle{color:#6f717a}
        :global(html[data-theme="light"]) .step-marker{border-color:#c6c8ce;color:#686a73}
        :global(html[data-theme="light"]) .step-current .step-marker{border-color:#777a84}
        :global(html[data-theme="light"]) .user-bubble{background:#f0f1f4;color:#26272d;border-color:#e1e2e6}
        :global(html[data-theme="light"]) .composer{background:#fff;border-color:#e5e6e9}
        :global(html[data-theme="light"]) textarea{background:#f6f7f9;color:#24252b;border-color:#dfe1e6}
        :global(html[data-theme="light"]) textarea::placeholder{color:#858791}
        :global(html[data-theme="light"]) .send-button{background:#202127;color:#fff}
        :global(html[data-theme="light"]) .art-overview{background:#f7f8f9;border-color:#e4e6e9}
        :global(html[data-theme="light"]) .art-overview-heading strong,:global(html[data-theme="light"]) .art-report{color:#27282e}
        :global(html[data-theme="light"]) .art-overview-heading small,:global(html[data-theme="light"]) .art-steps,:global(html[data-theme="light"]) .art-legend{color:#555761}
        :global(html[data-theme="light"]) .art-report{background:#fff;border-color:#dfe1e6}
        :global(html[data-theme="light"]) .art-failure{background:#fff3f3;color:#813b3d;border-color:#edc9ca}
        :global(html[data-theme="light"]) .report-heading{color:#42444d;border-color:#e2e4e8}
        :global(html[data-theme="light"]) .report-heading small,:global(html[data-theme="light"]) .footer-note,:global(html[data-theme="light"]) .file-name{color:#686a73}
        :global(html[data-theme="light"]) .history-warning{background:#fff7df;color:#705500;border-color:#ead58d}
        :global(html[data-theme="light"]) .attached-file{background:#eff7f1;border-color:#cce5d2;color:#315d3e}
        :global(html[data-theme="light"]) .mobile-chat-bar{background:#fff;border-color:#e2e4e8}
        :global(html[data-theme="light"]) .mobile-chat-bar button{background:#f5f6f8;color:#34363e;border-color:#dfe1e6}
        :global(html[data-theme="light"]) .mobile-chat-current{color:#666873}
        :global(html[data-theme="light"]) .mobile-module-menu{background:#fff;border-color:#e1e3e8;box-shadow:0 18px 52px #0002}
        :global(html[data-theme="light"]) .mobile-module-option{color:#292a30}
        :global(html[data-theme="light"]) .mobile-module-option:hover,:global(html[data-theme="light"]) .mobile-module-option.selected{background:#f0f1f4}
        :global(html[data-theme="light"]) .mobile-module-option.new-option{border-color:#e1e3e8;color:#25634f}
        :global(html[data-theme="light"]) .empty-actions button{background:#fff;color:#292a30;border-color:#dfe1e6}
        :global(html[data-theme="light"]) .empty-mark{background:#e5f5ef;color:#26735b}


      `}</style>
    </Shell>
  );
}








