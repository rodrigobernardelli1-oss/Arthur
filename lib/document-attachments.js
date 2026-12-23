import { unzipSync, strFromU8 } from "fflate";

const TYPES = {
  txt: "text/plain", md: "text/markdown", csv: "text/csv",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
};
export const DOCUMENT_TYPES = Object.values(TYPES);
export function attachmentType(name, type = "") {
  const ext = String(name || "").split(".").pop().toLowerCase();
  return TYPES[ext] || (["image/png","image/jpeg","image/webp","application/pdf"].includes(type) ? type : "");
}

function xmlText(s) {
  return String(s || "").replace(/<[^>]*>/g, "").replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (all, key) => {
    const named = { amp:"&", lt:"<", gt:">", quot:'"', apos:"'" };
    if (key[0] !== "#") return named[key.toLowerCase()] ?? all;
    const n = key[1]?.toLowerCase() === "x" ? parseInt(key.slice(2),16) : Number(key.slice(1));
    return Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
  });
}
function decodeText(bytes) {
  const utf = new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
  return (utf.match(/\uFFFD/g) || []).length > 2 ? new TextDecoder("windows-1252").decode(bytes) : utf;
}
export function extractDocumentText(filename, mime, base64) {
  const bytes = new Uint8Array(Buffer.from(base64, "base64"));
  if (bytes.length > 15 * 1024 * 1024) throw new Error("O documento deve ter até 15 MB.");
  let text = "";
  if (["text/plain","text/markdown","text/csv"].includes(mime)) text = decodeText(bytes);
  else {
    let expanded = 0;
    const files = unzipSync(bytes, { filter: entry => {
      const relevant = mime === TYPES.docx
        ? /^word\/(document|footnotes|endnotes)\.xml$/.test(entry.name)
        : /^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(entry.name);
      if (!relevant) return false;
      expanded += entry.originalSize;
      if (expanded > 24 * 1024 * 1024) throw new Error("O documento descompactado é grande demais. Divida o arquivo.");
      return true;
    } });
    if (mime === TYPES.docx) {
      text = Object.keys(files).sort().map(name => {
        const xml = strFromU8(files[name]);
        return Array.from(xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g), m => xmlText(m[0].replace(/<w:tab\b[^>]*\/>/g, "\t").replace(/<w:br\b[^>]*\/>/g, "\n"))).join("\n");
      }).join("\n");
    } else if (mime === TYPES.xlsx) {
      const sharedXml = files["xl/sharedStrings.xml"] ? strFromU8(files["xl/sharedStrings.xml"]) : "";
      const shared = Array.from(sharedXml.matchAll(/<si(?:\s[^>]*)?>[\s\S]*?<\/si>/g), m => xmlText(m[0]));
      text = Object.keys(files).filter(n => /worksheets\/sheet\d+\.xml$/.test(n)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).map(name => {
        const xml = strFromU8(files[name]);
        const rows = Array.from(xml.matchAll(/<row\b[^>]*>[\s\S]*?<\/row>/g), row => {
          const cells = Array.from(row[0].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g), cell => {
            const ref = cell[1].match(/\br="([^"]+)"/)?.[1] || "";
            const type = cell[1].match(/\bt="([^"]+)"/)?.[1] || "";
            const value = cell[2]?.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1] || "";
            const val = type === "s" ? (shared[Number(value)] ?? "") : type === "inlineStr" ? xmlText(cell[2]) : xmlText(value);
            return val ? ref + ": " + val : "";
          }).filter(Boolean);
          return cells.join(" | ");
        }).filter(Boolean);
        return name.split("/").pop() + "\n" + rows.join("\n");
      }).join("\n\n");
    }
  }
  if (!text.trim()) throw new Error("Não encontrei texto legível em " + filename + ".");
  if (text.length > 180000) throw new Error("O texto de " + filename + " é muito extenso. Divida o documento para evitar uma análise incompleta.");
  return text;
}

