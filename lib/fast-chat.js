export function isSimpleGreeting(message){
 const s=String(message||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
 return /^(?:oi|ola|oie|e ai|bom dia|boa tarde|boa noite|obrigado|obrigada|valeu)[!.,? ]*$/.test(s);
}
// Resposta natural pelo provedor, sem consultar fontes operacionais para uma saudação isolada.
export async function quickGreeting(message,history,openaiKeys,googleKeys,signal){
 const instruction="Responda em português brasileiro de maneira cordial e natural. Seja breve e acompanhe o tom do usuário. Não mencione ferramentas ou capacidades sem necessidade.";
 const recent=(history||[]).slice(-4).map(m=>({role:m.role==="assistant"?"assistant":"user",content:m.content.slice(0,500)}));
 for(const key of openaiKeys.slice(0,1)){
  try{
   const r=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+key},
    signal:AbortSignal.any([signal,AbortSignal.timeout(8000)]),
    body:JSON.stringify({model:process.env.OPENAI_FAST_MODEL||"gpt-4.1-mini",instructions:instruction,input:[...recent,{role:"user",content:message}],max_output_tokens:350,store:false})});
   if(!r.ok)continue;
   const j=await r.json(),answer=j.output_text||j.output?.filter(x=>x.type==="message").flatMap(x=>x.content||[]).filter(x=>x.type==="output_text").map(x=>x.text).join("\n");
   if(answer?.trim())return answer.trim();
  }catch{}
 }
 for(const key of googleKeys.slice(0,1)){
  try{
   const model=process.env.GEMINI_FAST_MODEL||"gemini-3.1-flash-lite";
   if(!/^[a-zA-Z0-9._-]+$/.test(model))continue;
   const r=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":key},
    signal:AbortSignal.any([signal,AbortSignal.timeout(8000)]),
    body:JSON.stringify({systemInstruction:{parts:[{text:instruction}]},contents:[...recent.map(m=>({role:m.role==="assistant"?"model":"user",parts:[{text:m.content}]})),{role:"user",parts:[{text:message}]}],generationConfig:{maxOutputTokens:350}})});
   if(!r.ok)continue;
   const j=await r.json(),answer=j.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("");
   if(answer?.trim())return answer.trim();
  }catch{}
 }
 return null;
}

