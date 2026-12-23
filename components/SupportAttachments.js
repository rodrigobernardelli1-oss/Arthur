"use client";
import {useEffect,useRef,useState} from "react";
function isImage(f){return /^image\/(png|jpeg|webp|gif)$/i.test(f.type||f.mimeType||"")||/\.(png|jpe?g|webp|gif)$/i.test(f.name||"");}
function Attachment({file,getUrl,onRemove,onDownload}){
 const [url,setUrl]=useState(""),[error,setError]=useState("");
 const dialog=useRef(null),image=isImage(file),local=typeof File!=="undefined"&&file instanceof File;
 useEffect(()=>{
  let live=true,objectUrl="";
  if(!image)return;
  if(local){objectUrl=URL.createObjectURL(file);setUrl(objectUrl);}
  else if(getUrl){getUrl(file).then(u=>{if(live)setUrl(u);}).catch(()=>{if(live)setError("Prévia indisponível");});}
  return()=>{live=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[file,getUrl,image,local]);
 return <div className="support-attachment">
  {image?<button type="button" className="support-attachment-image" disabled={!url} onClick={()=>dialog.current?.showModal()} aria-label={"Ampliar "+file.name}>
   {url?<img src={url} alt={file.name}/>:<span>{error||"Carregando prévia…"}</span>}
  </button>:<button type="button" onClick={()=>onDownload?.(file)} disabled={local}>▤ {file.name}</button>}
  {onRemove&&<button type="button" className="support-attachment-remove" onClick={onRemove} aria-label={"Remover "+file.name}>×</button>}
  {image&&url&&<dialog ref={dialog} className="support-image-dialog"><button type="button" onClick={()=>dialog.current?.close()} aria-label="Fechar prévia">×</button><img src={url} alt={file.name}/></dialog>}
 </div>;
}
export default function SupportAttachments({files=[],getUrl,onRemove,onDownload}){
 if(!files.length)return null;
 return <div className="support-attachments">{files.map((f,i)=><Attachment key={f.path||f.name+":"+f.size+":"+i} file={f} getUrl={getUrl} onRemove={onRemove?()=>onRemove(i):null} onDownload={onDownload}/>)}
  <style jsx global>{`
   .support-attachments{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0;white-space:normal}
   .support-attachment{position:relative;max-width:100%}
   .support-panel .support-attachment-image{padding:0;overflow:hidden;display:grid;place-items:center;border:1px solid #8885;border-radius:10px;min-width:80px;min-height:54px}
   .support-attachment-image img{display:block;width:110px;height:82px;object-fit:cover}
   .support-panel .support-attachment-remove{position:absolute;top:3px;right:3px;border:0;border-radius:50%;width:22px;height:22px;padding:0;background:#252731dd;color:white;line-height:1}
   .support-image-dialog{border:1px solid #8886;border-radius:14px;background:#222;color:white;max-width:94vw;max-height:90dvh;padding:30px 10px 10px}
   .support-image-dialog::backdrop{background:#000b}.support-image-dialog img{display:block;max-width:88vw;max-height:75dvh;object-fit:contain}
   .support-image-dialog button{position:absolute;right:6px;top:3px}
  `}</style>
 </div>;
}

