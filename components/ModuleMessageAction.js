"use client";
import {useState} from "react";
import {supabase} from "../lib/supabase";
import {AREAS,criarPreLancamento,preLink} from "../lib/pre-lancamentos";
const blank={descricao:"",referencia:"",valor:"",vencimento:"",favorecido:"",documento:"",data:"",detalhes:"",tipo:"conta_pagar"};
const btn={border:"1px solid #8886",background:"transparent",color:"inherit",borderRadius:8,padding:"7px 10px",cursor:"pointer",font:"inherit"};
const field={width:"100%",padding:9,borderRadius:8,border:"1px solid #8887",background:"transparent",color:"inherit",font:"inherit"};
export default function ModuleMessageAction({content,folder}){
 const initial=AREAS.find(([,name])=>name===folder)?.[0]||"financeiro";
 const [mode,setMode]=useState(""),[area,setArea]=useState(initial),[form,setForm]=useState(blank),[query,setQuery]=useState(""),
 [rows,setRows]=useState([]),[target,setTarget]=useState(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 function open(which){
  setArea(initial);setMode(which);setRows([]);setTarget(null);setQuery("");setNotice("");
  setForm({...blank,descricao:String(content||"").replace(/[*#]/g,"").split("\n")[0].slice(0,250),detalhes:String(content||"").slice(0,3000)});
 }
 function change(k,v){setForm(f=>({...f,[k]:v}));}
 async function add(){
  if(!form.descricao.trim()||(area==="financeiro"?!(Number(form.valor)>0):!form.referencia.trim())){setNotice("Informe a descrição e "+(area==="financeiro"?"um valor válido.":"a referência."));return;}
  setBusy(true);setNotice("");
  try{
   const d=area==="financeiro"?{tipo:form.tipo,descricao:form.descricao,favorecido:form.favorecido,documento:form.documento,valor:Number(form.valor),vencimento:form.vencimento,status:"aberto",detalhes:form.detalhes}:
    {setor:area,referencia:form.referencia,descricao:form.descricao,data:form.data,detalhes:form.detalhes};
   const id=await criarPreLancamento(area==="financeiro"?"criar_financeiro":"registrar_setor",d,form.descricao);
   setMode("");
   const {data:result,error}=await supabase.rpc("arthur_decidir_acao",{p_id:id,p_confirmar:true});
   if(error||result?.status!=="confirmada"){
    setNotice("Pré-lançamento salvo. Confira e confirme em Pré-lançamentos. "+(error?.message||""));return;
   }
   setNotice("Registro confirmado e gravado no módulo. ID "+result.resultado?.id+".");
  }catch(e){setNotice(e.message);}finally{setBusy(false);}
 }
 async function search(){
  if(query.trim().length<2){setNotice("Digite ao menos duas letras ou a referência.");return;}
  setBusy(true);setNotice("");setTarget(null);setRows([]);
  try{
   const q=query.trim().replace(/[%_*,()]/g,"");
   const table=area==="financeiro"?"financeiro_lancamentos":"arthur_registros_operacionais";
   let req=supabase.from(table).select(area==="financeiro"?"id,descricao,favorecido,valor,status,atualizado_em":"id,referencia,descricao,status,atualizado_em");
   req=area==="financeiro"?req.or("descricao.ilike.%"+q+"%,favorecido.ilike.%"+q+"%").in("status",["aberto","confirmado"]):
    req.eq("setor",area).or("descricao.ilike.%"+q+"%,referencia.ilike.%"+q+"%");
   const {data,error}=await req.limit(30);if(error)throw error;
   setRows(data||[]);if(!data?.length)setNotice("Nenhum registro encontrado.");
  }catch(e){setNotice(e.message||"Falha na busca.");}finally{setBusy(false);}
 }
 async function remove(){
  if(!target)return;setBusy(true);setNotice("");
  try{
   const {error}=await supabase.rpc("arthur_excluir_registro",{p_area:area,p_id:String(target.id),p_versao:target.atualizado_em});
   if(error)throw error;setMode("");setTarget(null);setNotice(area==="financeiro"?"Título cancelado e registrado na auditoria.":"Registro excluído e registrado na auditoria.");
  }catch(e){setNotice(e.message||"Não foi possível excluir.");}finally{setBusy(false);}
 }
 const input=(label,k,type="text")=><label style={{display:"grid",gap:4}}>{label}<input style={field} type={type} value={form[k]} onChange={e=>change(k,e.target.value)}/></label>;
 return <div style={{marginTop:8}}>
  <button type="button" style={btn} onClick={()=>open("add")}>＋ Adicionar ao banco</button>{" "}
  <button type="button" style={btn} onClick={()=>open("remove")}>Excluir registro</button>
  {notice&&!mode&&<p role="status">{notice} {notice.includes("Pré-lançamento")&&<a href={preLink(area)}>Abrir pré-lançamentos</a>}</p>}
  {mode&&<div role="dialog" aria-label={mode==="add"?"Adicionar ao banco":"Excluir registro"} style={{position:"fixed",inset:0,zIndex:95,background:"#0008",display:"grid",placeItems:"center",padding:12}}>
   <div style={{width:"min(480px,100%)",maxHeight:"85dvh",overflow:"auto",background:"var(--panel, #242730)",color:"var(--text, #eee)",borderRadius:15,padding:18,display:"grid",gap:10}}>
    <strong>{mode==="add"?"Adicionar ao módulo":"Excluir registro"}</strong>
    <label>Módulo<select style={field} value={area} onChange={e=>{setArea(e.target.value);setRows([]);setTarget(null);setNotice("");}}>{AREAS.map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
    {mode==="add"?<>
     {input("Descrição","descricao")}
     {area==="financeiro"?<>
      <label>Tipo<select style={field} value={form.tipo} onChange={e=>change("tipo",e.target.value)}>{[["conta_pagar","Conta a pagar"],["conta_receber","Conta a receber"],["salario","Salário"],["retirada","Retirada"],["entrada_caixa","Entrada de caixa"],["saida_caixa","Saída de caixa"]].map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
      {input("Favorecido","favorecido")}{input("Documento","documento")}{input("Valor em reais","valor","number")}{input("Vencimento","vencimento","date")}
     </>:<>{input("Referência / OS / placa","referencia")}{input("Data","data","date")}</>}
     <label>Detalhes<textarea style={field} value={form.detalhes} onChange={e=>change("detalhes",e.target.value)} rows={4}/></label>
     <button style={btn} disabled={busy} onClick={()=>void add()}>Confirmar e adicionar ao módulo</button>
    </>:<>
     <input style={field} value={query} placeholder="Nome ou referência" onChange={e=>setQuery(e.target.value)}/>
     <button style={btn} disabled={busy} onClick={()=>void search()}>Buscar registros</button>
     {rows.map(r=><button key={r.id} style={btn} onClick={()=>setTarget(r)}>{r.referencia||r.favorecido||""} · {r.descricao} {r.valor!=null&&" · R$ "+Number(r.valor).toLocaleString("pt-BR",{minimumFractionDigits:2})}</button>)}
     {target&&<><p>Confirmar exclusão de <b>{target.descricao}</b>? {area==="financeiro"?"O título será cancelado.":"O registro operacional será excluído."}</p>
      <button style={{...btn,background:"#a72b2b",color:"#fff"}} disabled={busy} onClick={()=>void remove()}>Confirmar exclusão</button></>}
    </>}
    {notice&&<p role="status">{notice}</p>}
    <button style={btn} onClick={()=>{setMode("");setNotice("");}} disabled={busy}>Fechar</button>
   </div>
  </div>}
 </div>;
}
