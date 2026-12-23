"use client";
import {useCallback,useEffect,useState} from "react";
import {supabase} from "./supabase";
import {systemUpdates} from "./system-updates";

export async function readSystemUpdates(includeInactive=false) {
  let query=supabase.from("arthur_banners_sistema").select("*").order("date",{ascending:false}).order("created_at",{ascending:false});
  if(!includeInactive) query=query.eq("active",true);
  const {data,error}=await query;
  if(error) {
    if(error.code==="42P01" || error.code==="PGRST205")
      return systemUpdates.map(item=>({...item,active:true}));
    throw error;
  }
  return Promise.all((data||[]).map(async item=>{
    if(!item.image_path) return item;
    const signed=await supabase.storage.from("arthur-banners").createSignedUrl(item.image_path,3600);
    return {...item,image:signed.data?.signedUrl||""};
  }));
}
export function useSystemUpdates(includeInactive=false) {
  const [items,setItems]=useState([]), [canManage,setCanManage]=useState(false);
  const [error,setError]=useState(""), [loading,setLoading]=useState(true);
  const reload=useCallback(async()=>{
    try {
      const result=await readSystemUpdates(includeInactive);
      setItems(result); setError("");
    } catch { setError("Não foi possível carregar as atualizações."); }
    finally { setLoading(false); }
  },[includeInactive]);
  useEffect(()=>{
    let alive=true;
    reload();
    supabase.rpc("arthur_pode_gerenciar_banners").then(({data})=>{if(alive)setCanManage(data===true);});
    const timer=setInterval(reload,60000);
    return ()=>{alive=false;clearInterval(timer);};
  },[reload]);
  return {items,canManage,error,loading,reload};
}
