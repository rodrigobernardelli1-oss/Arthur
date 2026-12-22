"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

function isImage(file) {
  return String(file.mimeType || "").startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(file.name || "");
}
function isPdf(file) {
  return file.mimeType === "application/pdf" || /\.pdf$/i.test(file.name || "");
}

async function previewSource(file) {
  if (file.previewUrl) return file.previewUrl;
  if (!file.storagePath) return "";
  const { data, error } = await supabase.storage.from(file.storageBucket === "arthur-anexos" ? "arthur-anexos" : "arthur-arte").createSignedUrl(file.storagePath, 3600);
  if (error || !data?.signedUrl) throw new Error("Não foi possível abrir este anexo. Tente novamente.");
  return data.signedUrl;
}

function DocumentIcon({ pdf }) {
  return <span className="document-icon" aria-hidden="true">
    <svg width="27" height="32" viewBox="0 0 27 32" fill="none">
      <path d="M5 2h11l7 7v20H5z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/>
      <path d="M16 2v8h7" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/>
    </svg>
    <b>{pdf ? "PDF" : "FILE"}</b>
  </span>;
}

function AttachmentTile({ file, onOpen, onRemove, disabled }) {
  const tile = useRef(null);
  const [src, setSrc] = useState(file.previewUrl || "");
  useEffect(() => {
    let active = true;
    let observer;
    if (!isImage(file) || file.previewUrl || !file.storagePath) return;
    const load = () => { void previewSource(file).then((url) => { if (active) setSrc(url); }).catch(() => {}); };
    if (typeof IntersectionObserver === "undefined") { load(); }
    else if (tile.current) {
      observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) { observer.disconnect(); load(); }
      }, { rootMargin: "150px" });
      observer.observe(tile.current);
    }
    return () => { active = false; observer?.disconnect(); };
  }, [file]);
  return <div className="attachment-tile" ref={tile}>
    <button type="button" className="attachment-open" onClick={() => onOpen(file)} aria-label={"Visualizar " + file.name}>
      <span className="attachment-thumb">
        {isImage(file) && src ? <img src={src} alt="" loading="lazy" /> : <DocumentIcon pdf={isPdf(file)} />}
      </span>
      <span className="attachment-label"><strong title={file.name}>{file.name}</strong><small>{isPdf(file) ? "PDF" : isImage(file) ? "Imagem" : "Arquivo"} · {file.storagePath || file.previewUrl ? "Visualizar" : "Sem prévia"}</small></span>
    </button>
    {onRemove && <button type="button" className="attachment-remove" aria-label={"Remover " + file.name} onClick={onRemove} disabled={disabled}>×</button>}
  </div>;
}

export default function AttachmentPreviews({ files = [], onRemove, disabled = false }) {
  const [selected, setSelected] = useState(null);
  const [source, setSource] = useState("");
  const [error, setError] = useState("");
  const dialog = useRef(null);
  useEffect(() => {
    if (!selected) return;
    let active = true;
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    setSource(""); setError("");
    previewSource(selected).then((url) => {
      if (!active) return;
      if (url) setSource(url);
      else setError("Este anexo antigo não tem arquivo disponível para visualização.");
    }).catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [selected]);
  function close() { dialog.current?.close(); setSelected(null); }
  if (!files.length) return null;
  return <div className="attachment-previews">
    {files.map((file, index) => <AttachmentTile key={(file.storagePath || file.previewUrl || file.name) + "-" + index} file={file} onOpen={setSelected} onRemove={onRemove ? () => onRemove(index) : undefined} disabled={disabled} />)}
    {selected && <dialog ref={dialog} className="attachment-dialog" onClose={() => setSelected(null)} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div className="preview-header"><strong>{selected.name}</strong><button type="button" onClick={close} aria-label="Fechar visualização">×</button></div>
      <div className="preview-body">
        {error ? <p role="alert">{error}</p> : !source ? <p>Carregando prévia…</p> : isImage(selected)
          ? <img src={source} alt={selected.name} />
          : isPdf(selected) ? <iframe src={source} title={selected.name} /> : <a href={source} target="_blank" rel="noreferrer">Abrir arquivo</a>}
      </div>
    </dialog>}
    <style jsx global>{`
      .attachment-previews{display:flex;flex-wrap:wrap;gap:8px;margin:7px 0;white-space:normal;max-width:100%}
      .attachment-tile{display:flex;align-items:center;min-width:0;max-width:min(290px,100%);border:1px solid #7775;border-radius:12px;background:#8881;overflow:hidden}
      .attachment-open{display:flex;align-items:center;gap:9px;min-width:0;padding:5px;border:0;background:transparent;color:inherit;text-align:left;cursor:pointer;font:inherit}
      .attachment-open:hover,.attachment-remove:hover{background:#8882}
      .attachment-thumb{width:52px;height:48px;display:grid;place-items:center;flex:none;border-radius:8px;overflow:hidden;background:#8882}
      .attachment-thumb img{width:100%;height:100%;object-fit:cover}
      .document-icon{position:relative;display:grid;place-items:center;color:#d45b59}
      .document-icon b{position:absolute;bottom:4px;left:2px;font:700 8px system-ui;background:#fff;color:#a73737;border-radius:2px;padding:1px 2px}
      .attachment-label{display:flex;flex-direction:column;min-width:0;gap:3px;max-width:190px;line-height:1.25}
      .attachment-label strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:600}
      .attachment-label small{font-size:10px;opacity:.72}
      .attachment-remove,.preview-header button{border:0;background:transparent;color:inherit;cursor:pointer;font-size:20px;padding:5px 9px;border-radius:8px}
      .attachment-dialog{width:min(920px,94vw);max-width:94vw;max-height:90dvh;padding:0;border:1px solid #8885;border-radius:16px;background:var(--panel,#202126);color:var(--text,#eee);overflow:hidden;box-shadow:0 18px 65px #0006}
      .attachment-dialog::backdrop{background:#0009;backdrop-filter:blur(3px)}
      .preview-header{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-bottom:1px solid #8884}
      .preview-header strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px}
      .preview-body{display:grid;place-items:center;min-height:100px;max-height:75dvh;overflow:auto;padding:10px}
      .preview-body img{display:block;max-width:100%;max-height:72dvh;object-fit:contain}
      .preview-body iframe{width:100%;height:70dvh;border:0;background:white}
      @media(max-width:760px){.attachment-thumb{width:44px;height:42px}.attachment-label{max-width:150px}.attachment-dialog{width:96vw;max-width:96vw}.preview-body{padding:5px}}
    `}</style>
  </div>;
}
