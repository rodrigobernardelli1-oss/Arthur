"use client";
import {useState} from "react";
import Link from "next/link";
import {supabase} from "../lib/supabase";
import {useSystemUpdates} from "../lib/use-system-updates";
import {updateDate} from "../lib/system-updates";

function today(){
  return new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
}
const blank=()=>({title:"",subtitle:"",date:today(),active:true,sections:[{title:"",text:""}]});
export default function BannerManager(){
  const {items,canManage,error,loading,reload}=useSystemUpdates(true);
  const [form,setForm]=useState(null), [file,setFile]=useState(null), [busy,setBusy]=useState(false), [notice,setNotice]=useState("");
  const change=(key,value)=>setForm(f=>({...f,[key]:value}));
  const edit=item=>{setForm({...item,sections:(item.sections?.length?item.sections:[{title:"",text:""}]).map(s=>({...s}))});setFile(null);setNotice("");};
  function section(i,key,value){
    change("sections",form.sections.map((s,n)=>n===i?{...s,[key]:value}:s));
  }
  function chooseFile(f){
    if(!f)return;
    if(!["image/png","image/jpeg","image/webp"].includes(f.type)||f.size>5242880){
      setNotice("Escolha uma imagem PNG, JPG ou WebP de até 5 MB."); return;
    }
    setNotice("");setFile(f);
  }
  async function save(e){
    e.preventDefault();
    if(!form.title.trim()||!form.subtitle.trim()||!form.date||(!form.slug&&!file))return;
    setBusy(true);setNotice("");
    let uploaded=null;
    try {
      if(file){
        const ext={"image/png":"png","image/jpeg":"jpg","image/webp":"webp"}[file.type];
        uploaded=crypto.randomUUID()+"."+ext;
        const r=await supabase.storage.from("arthur-banners").upload(uploaded,file,{contentType:file.type,upsert:false});
        if(r.error)throw r.error;
      }
      const payload={title:form.title.trim(),subtitle:form.subtitle.trim(),date:form.date,active:form.active,
        sections:form.sections.filter(s=>s.title.trim()||s.text.trim()).map(s=>({title:s.title.trim(),text:s.text.trim()})),
        image:uploaded?"":(form.image_path?"":form.image||""),image_path:uploaded||form.image_path||null};
      const result=form.slug
        ?await supabase.from("arthur_banners_sistema").update(payload).eq("slug",form.slug).select("slug").single()
        :await supabase.from("arthur_banners_sistema").insert({...payload,slug:crypto.randomUUID()}).select("slug").single();
      if(result.error)throw result.error;
      if(uploaded&&form.image_path){
        const cleanup=await supabase.storage.from("arthur-banners").remove([form.image_path]);
        if(cleanup.error){setNotice("Banner salvo. A imagem anterior precisa de limpeza no armazenamento.");}
      }
      if(!uploaded||!form.image_path)setNotice("Banner salvo.");
      setForm(null);setFile(null);await reload();
    } catch(err){
      if(uploaded)await supabase.storage.from("arthur-banners").remove([uploaded]);
      setNotice("Não foi possível salvar o banner. "+(err.message||"Tente novamente."));
    } finally{setBusy(false);}
  }
  async function action(item,kind){
    if(kind==="delete"&&!window.confirm("Excluir este banner permanentemente?"))return;
    setBusy(true);setNotice("");
    try{
      let r;
      if(kind==="only")r=await supabase.rpc("arthur_banners_mostrar_apenas",{p_slug:item.slug});
      else if(kind==="delete")r=await supabase.from("arthur_banners_sistema").delete().eq("slug",item.slug).select("slug").single();
      else r=await supabase.from("arthur_banners_sistema").update({active:!item.active}).eq("slug",item.slug).select("slug").single();
      if(r.error)throw r.error;
      if(kind==="delete"&&item.image_path){
        const cleanup=await supabase.storage.from("arthur-banners").remove([item.image_path]);
        if(cleanup.error)setNotice("Banner excluído. A imagem precisa de limpeza no armazenamento.");
      }
      await reload();
    }catch(err){setNotice("Não foi possível concluir a ação. "+(err.message||""));}
    finally{setBusy(false);}
  }
  if(loading)return <p>Carregando…</p>;
  if(!canManage)return <p>Você não tem acesso ao gerenciamento de banners.</p>;
  return <div className="banner-admin">
    <Link href="/atualizacoes">← Atualizações</Link>
    <p>Publique banners e escolha quais ficam disponíveis para os usuários.</p>
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {!form&&<button onClick={()=>{setForm(blank());setFile(null);setNotice("");}}>Novo banner</button>}
    {form&&<form onSubmit={save} className="banner-form">
      <h3>{form.slug?"Editar banner":"Novo banner"}</h3>
      <label>Título<input required maxLength={120} value={form.title} onChange={e=>change("title",e.target.value)}/></label>
      <label>Texto curto do banner<input required maxLength={160} value={form.subtitle} onChange={e=>change("subtitle",e.target.value)}/></label>
      <label>Data<input type="date" required value={form.date?.slice(0,10)||""} onChange={e=>change("date",e.target.value)}/></label>
      <label>Imagem {form.slug&&"(opcional para substituir)"}<input type="file" accept="image/png,image/jpeg,image/webp" required={!form.slug} onChange={e=>chooseFile(e.target.files?.[0])}/></label>
      {file&&<small>{file.name}</small>}
      {form.sections.map((s,i)=><div className="banner-section" key={i}>
        <label>Título da melhoria<input value={s.title} maxLength={120} onChange={e=>section(i,"title",e.target.value)}/></label>
        <label>Descrição<textarea rows={4} value={s.text} onChange={e=>section(i,"text",e.target.value)}/></label>
        <button type="button" onClick={()=>change("sections",form.sections.filter((_,n)=>n!==i))}>Remover seção</button>
      </div>)}
      <button type="button" onClick={()=>change("sections",[...form.sections,{title:"",text:""}])}>Adicionar seção</button>
      <label><input type="checkbox" checked={form.active} onChange={e=>change("active",e.target.checked)}/> Ativo</label>
      <div><button disabled={busy} type="submit">Salvar banner</button> <button type="button" onClick={()=>{setForm(null);setFile(null);}}>Cancelar</button></div>
    </form>}
    <div className="banner-admin-list">{items.map(item=><article key={item.slug}>
      {item.image&&<img src={item.image} alt=""/>}
      <div><small>{updateDate(item.date)} · {item.active?"Ativo":"Inativo"}</small><h3>{item.title}</h3><p>{item.subtitle}</p>
        <div className="banner-actions">
          <button disabled={busy} onClick={()=>edit(item)}>Editar</button>
          <button disabled={busy} onClick={()=>action(item,"toggle")}>{item.active?"Inativar":"Ativar"}</button>
          <button disabled={busy} onClick={()=>action(item,"only")}>Mostrar somente este</button>
          <button disabled={busy} className="banner-delete" onClick={()=>action(item,"delete")}>Excluir</button>
        </div>
      </div>
    </article>)}</div>
    <style jsx global>{`
      .banner-admin{max-width:850px;margin:20px auto;color:var(--text)}
      .banner-admin button,.banner-admin input,.banner-admin textarea{font:inherit}
      .banner-admin button{border:1px solid var(--border);border-radius:9px;padding:8px 12px;background:var(--panel);color:var(--text);cursor:pointer}
      .banner-admin button:disabled{opacity:.5;cursor:wait}
      .banner-form,.banner-section{display:grid;gap:12px;padding:16px;border:1px solid var(--border);border-radius:14px;margin:14px 0}
      .banner-form label{display:grid;gap:5px;font-size:14px}
      .banner-form input:not([type=checkbox]),.banner-form textarea{width:100%;box-sizing:border-box;border:1px solid var(--border);border-radius:8px;background:var(--panel);color:var(--text);padding:9px}
      .banner-admin-list{display:grid;gap:12px;margin-top:20px}
      .banner-admin-list article{display:flex;flex-wrap:wrap;gap:16px;border:1px solid var(--border);border-radius:14px;padding:12px}
      .banner-admin-list img{width:155px;height:103px;object-fit:cover;border-radius:9px}
      .banner-actions{display:flex;flex-wrap:wrap;gap:6px}
      .banner-admin .banner-delete{color:#dc4545}
    `}</style>
  </div>;
}
