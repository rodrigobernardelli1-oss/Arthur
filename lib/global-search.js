import {SOURCES} from "./global-sources.js";
import {matchesScan} from "./slash-commands.js";
import {normalizeKnowledge} from "./knowledge-retrieval.js";

export function searchVariants(terms=[]) {
  return [...new Set(terms.flatMap(term=>{
    const raw=String(term).toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join("")||"";
    const plain=normalizeKnowledge(raw);
    return [raw,plain,...(plain.length>=7?[plain.slice(0,4)]:[])];
  }).filter(v=>v.length>=3).slice(0,40))];
}

// Cada página é lida na mesma ordem. Uma mudança de contagem ou erro impede
// classificar a busca como completa.
export async function* scanSourcePages(db,key,userId,terms=[],deadline=Date.now()+55000, fullScan=false) {
  const cfg=SOURCES[key];
  if(!cfg || (cfg.userColumn && !userId)) {yield {type:"error",source:key};return;}
  const variants=searchVariants(terms);
  let offset=0,expected=null;
  try {
    while(Date.now()<deadline) {
      let q=db.from(cfg.table).select(cfg.columns.join(","),{count:"exact"});
      if(cfg.userColumn)q=q.eq(cfg.userColumn,userId);
      if(cfg.companyColumn)q=q.eq(cfg.companyColumn,cfg.companyValue);
      if(cfg.activeColumn)q=q.eq(cfg.activeColumn,true);
      if(!fullScan && variants.length && cfg.search.length)
        q=q.or(variants.flatMap(v=>cfg.search.map(c=>c+".ilike.%"+v+"%")).join(","));
      q=q.order(cfg.columns[0],{ascending:true}).range(offset,offset+499);
      if(typeof q.abortSignal==="function")q=q.abortSignal(AbortSignal.timeout(Math.max(1000,deadline-Date.now())));
      const {data,error,count}=await q;
      if(error || count==null || expected!==null && count!==expected) {
        yield {type:"error",source:key,read:offset};return;
      }
      expected=count;
      const rows=data||[];
      if(rows.length){yield {type:"page",source:key,rows};offset+=rows.length;}
      if(offset>=expected){yield {type:"complete",source:key,read:offset,count:expected};return;}
      if(!rows.length)break;
    }
  } catch {}
  yield {type:"error",source:key,read:offset};
}

export async function scanGlobalEvidence(db,userId,terms=[],onProgress=()=>{},options={}) {
  const keys=Object.keys(SOURCES);
  const deadline=Date.now()+(options.timeout||55000);
  const perSource=Math.floor((options.maxChars||85000)/keys.length);
  const sections=[],coverage=[];
  let next=0;
  async function worker() {
    while(next<keys.length) {
      const key=keys[next++],cfg=SOURCES[key];
      const selected=[];let size=0,read=0,matched=0,complete=false,count=null,shortened=0;
      for await(const page of scanSourcePages(db,key,userId,terms,deadline,Boolean(options.fullScan))) {
        if(page.type==="page") {
          read+=page.rows.length;
          for(const row of page.rows) {
            if(options.fullScan && !matchesScan(row,terms,options.request||""))continue;
            matched++;
            const encoded=JSON.stringify(row);
            if(size+encoded.length<=perSource) {selected.push(row);size+=encoded.length+1;}
            else if(!selected.length && size===0 && encoded.length>perSource) {
              // Preserve a usable passage from a large document and disclose the omission.
              const compact={};
              for(const [field,value] of Object.entries(row)) {
                if(typeof value!=="string" || value.length<1200)compact[field]=value;
                else {
                  const normalized=normalizeKnowledge(value);
                  const at=terms.map(t=>normalized.indexOf(normalizeKnowledge(t))).find(n=>n>=0)??0;
                  const start=Math.max(0,at-400);
                  compact[field]=(start?"…":"")+value.slice(start,start+1200)+(start+1200<value.length?"…":"");
                }
              }
              const length=JSON.stringify(compact).length;
              if(length<=perSource){selected.push(compact);size=length+1;shortened++;}
            }
          }
        } else if(page.type==="complete") {complete=true;count=page.count;}
      }
      coverage.push({source:key,read,matched,count,complete,included:selected.length,shortened});
      if(selected.length)sections.push({source:cfg.label,key,rows:selected,notice:cfg.notice||null,
        incomplete:!complete || selected.length<matched || shortened>0});
    }
  }
  onProgress("Consultando as fontes de todos os módulos…");
  await Promise.all(Array.from({length:4},worker));
  return {sections,coverage,complete:coverage.every(c=>c.complete && c.included===c.matched && !c.shortened)};
}

